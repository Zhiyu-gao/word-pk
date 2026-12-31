"""自适应词汇量测评：贝叶斯 3PL IRT（含 25% 猜中修正）+ 分层词频难度。

核心思路（论文/答辩可直接引用）：
1. 每个官方词 i 根据词频 zipf（越大越常见）换算成难度 d_i：
   d_i = (5.2 - zipf_i) * 1.15，越生僻 d_i 越大。
2. 用户有一个潜在能力 θ（越大词汇量越高）。知道词 i 的概率服从 Rasch/1PL 模型：
   P(known_i | θ, d_i) = sigmoid(θ - d_i)。
3. 测试是四选一，不会的人仍有 g=25% 概率猜中，因此实际答对概率为：
   P(correct_i | θ, d_i) = g + (1-g) * sigmoid(θ - d_i)。
4. 用离散网格（-3.5 ~ 4.5，步长 0.05）上的贝叶斯后验做在线推断：
   每答一题，用上面的似然函数更新整条 θ 后验分布；网格积分避免小样本 MLE 跑到边界。
5. 自适应选词：计算 5 个官方等级各自的期望 Fisher 信息，挑信息量最大的等级，
   再从该等级挑难度最接近当前后验均值 θ 的词（最高区分度），每题动态调整。
6. 测完后，词汇量 = Σ_i E_{θ|数据}[sigmoid(θ - d_i)]：
   对全部 12,000+ 官方词逐个算“按当前能力估计认识它的概率”再求和；
   同时给出后验 2.5%~97.5% 分位对应的 95% 置信区间和五级词库分布。
7. 生成专属词库：优先收录本次答错词，其余按“认识概率约 42% 的 i+1 临界词”
   （sigmoid(θ-d)≈0.42）挑选，既不会太简单也不会难到完全看不懂。
"""
from __future__ import annotations

import hashlib
import json
import math
import random
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.vocab_book import VocabBook, VocabBookWord
from ..models.vocab_test import VocabTestSession
from ..models.word import Word
from ..services.word_service import official_word_filter

try:  # 生产镜像虚拟环境已安装 wordfreq；缺失时回退到等级默认词频
    from wordfreq import zipf_frequency as _zipf_frequency
except Exception:  # pragma: no cover
    _zipf_frequency = None

GUESS_PROB = 0.25  # 四选一的随机猜中概率 g
GRID_MIN, GRID_MAX, GRID_STEP = -3.5, 4.5, 0.05
THETA_GRID = [
    round(GRID_MIN + i * GRID_STEP, 4)
    for i in range(int(round((GRID_MAX - GRID_MIN) / GRID_STEP)) + 1)
]
PRIOR_MEAN = 0.8  # 先验能力：大约相当于四级中上水平，避免往极端偏
PRIOR_SD = 1.5
TARGET_KNOWN_PROB = 0.42  # 个性词库的 i+1 临界认识概率

LEVEL_NAMES = {
    1: "CET-4 基础",
    2: "CET-4 核心",
    3: "CET-6",
    4: "TOEFL",
    5: "IELTS/GRE",
}
LEVEL_FALLBACK_ZIPF = {1: 5.1, 2: 4.6, 3: 4.2, 4: 3.7, 5: 3.3}
DIFFICULTY_BIN = 0.1

_WORLD_CACHE: dict[str, Any] = {}


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    exp_x = math.exp(x)
    return exp_x / (1.0 + exp_x)


def word_difficulty(word: str, level: int) -> float:
    """把单词映射到 IRT 难度刻度：zipf 越低（越生僻）难度越大。"""
    lv = int(level or 2)
    fallback_zipf = LEVEL_FALLBACK_ZIPF.get(lv, 4.2)
    if _zipf_frequency is not None:
        try:
            z = float(_zipf_frequency((word or "").lower(), "en"))
        except Exception:
            z = fallback_zipf
        if z <= 0:
            z = fallback_zipf
    else:
        z = fallback_zipf
    difficulty = (5.2 - z) * 1.15
    return max(-1.5, min(4.7, difficulty))


def _load_world(db: Session) -> dict[str, Any]:
    """缓存全量官方词的难度、等级分组与难度直方图（词表不变时只算一次）。"""
    total = int(db.query(func.count(Word.id)).filter(official_word_filter()).scalar() or 0)
    max_id = int(db.query(func.max(Word.id)).filter(official_word_filter()).scalar() or 0)
    cache_key = f"{total}:{max_id}"
    if _WORLD_CACHE.get("key") == cache_key:
        return _WORLD_CACHE["data"]

    rows = db.query(Word.id, Word.word, Word.level).filter(official_word_filter()).all()
    words: list[dict[str, Any]] = []
    by_level: dict[int, list[dict[str, Any]]] = {lv: [] for lv in range(1, 6)}
    for word_id, word_text, level in rows:
        lv = int(level or 2)
        if lv < 1 or lv > 5:
            lv = 5
        item = {
            "id": int(word_id),
            "word": word_text,
            "level": lv,
            "difficulty": round(word_difficulty(word_text, lv), 4),
        }
        words.append(item)
        by_level[lv].append(item)

    histogram: dict[int, dict[float, int]] = {}
    for lv, items in by_level.items():
        bins: dict[float, int] = {}
        for item in items:
            bin_center = round(item["difficulty"] / DIFFICULTY_BIN) * DIFFICULTY_BIN
            bin_center = round(bin_center, 2)
            bins[bin_center] = bins.get(bin_center, 0) + 1
        histogram[lv] = bins

    data = {
        "words": words,
        "by_level": by_level,
        "total": len(words),
        "hist": histogram,
    }
    _WORLD_CACHE.clear()
    _WORLD_CACHE.update({"key": cache_key, "data": data})
    return data


def _prior_weights() -> list[float]:
    raw = [
        math.exp(-0.5 * ((theta - PRIOR_MEAN) / PRIOR_SD) ** 2)
        for theta in THETA_GRID
    ]
    total = sum(raw)
    return [value / total for value in raw]


def _likelihood(theta: float, difficulty: float, correct: bool) -> float:
    known = _sigmoid(theta - difficulty)
    if correct:
        return GUESS_PROB + (1.0 - GUESS_PROB) * known
    return (1.0 - GUESS_PROB) * (1.0 - known)


def posterior_distribution(answers: list[dict[str, Any]]) -> list[float]:
    """根据作答记录更新 θ 的后验分布（网格贝叶斯）。"""
    weights = _prior_weights()
    for answer in answers:
        difficulty = float(answer.get("difficulty", 1.5))
        correct = bool(answer.get("correct"))
        weights = [
            weight * _likelihood(theta, difficulty, correct)
            for weight, theta in zip(weights, THETA_GRID)
        ]
        total = sum(weights)
        if total <= 0:
            return _prior_weights()
        weights = [weight / total for weight in weights]
    return weights


def posterior_summary(weights: list[float]) -> tuple[float, float]:
    mean = sum(weight * theta for weight, theta in zip(weights, THETA_GRID))
    variance = sum(weight * (theta - mean) ** 2 for weight, theta in zip(weights, THETA_GRID))
    return mean, math.sqrt(max(variance, 0.0))


def _fisher_info(theta: float, difficulty: float) -> float:
    """3PL（猜中率 g）在能力 θ、题目难度 d 处的 Fisher 信息量。"""
    known = _sigmoid(theta - difficulty)
    correct_prob = GUESS_PROB + (1.0 - GUESS_PROB) * known
    return (1.0 - GUESS_PROB) * known * known * (1.0 - known) / max(correct_prob, 1e-9)


def _band_information(
    weights: list[float],
    by_level: dict[int, list[dict[str, Any]]],
) -> dict[int, float]:
    """每个等级的代表性难度分位点上的平均期望 Fisher 信息。"""
    infos: dict[int, float] = {}
    for level in range(1, 6):
        items = by_level.get(level) or []
        if not items:
            continue
        diffs = sorted(item["difficulty"] for item in items)
        n = len(diffs)
        quantile_points = [diffs[min(n - 1, int(n * q))] for q in (0.1, 0.3, 0.5, 0.7, 0.9)]
        level_info = 0.0
        for difficulty in quantile_points:
            level_info += sum(
                weight * _fisher_info(theta, difficulty)
                for weight, theta in zip(weights, THETA_GRID)
            )
        infos[level] = level_info / len(quantile_points)
    return infos


def _meaning_conflicts(a: str, b: str) -> bool:
    a, b = a.strip(), b.strip()
    if not a or not b:
        return True
    return a == b or a in b or b in a


def _build_options(db: Session, word: Word, rng: random.Random) -> list[str]:
    """正确释义 + 3 个同等级、长度相近的干扰项（避免选项长度泄露答案）。"""
    correct = (word.meaning or "").strip()
    rows = (
        db.query(Word.id, Word.meaning)
        .filter(
            official_word_filter(),
            Word.level == word.level,
            Word.id != word.id,
            Word.meaning.isnot(None),
        )
        .order_by(func.random())
        .limit(80)
        .all()
    )
    pool: list[str] = []
    for _, meaning in rows:
        text = (meaning or "").strip()
        if not text or _meaning_conflicts(text, correct) or text in pool:
            continue
        pool.append(text)
    if len(pool) < 3:
        extra = (
            db.query(Word.id, Word.meaning)
            .filter(official_word_filter(), Word.id != word.id, Word.meaning.isnot(None))
            .order_by(func.random())
            .limit(80)
            .all()
        )
        for _, meaning in extra:
            text = (meaning or "").strip()
            if not text or _meaning_conflicts(text, correct) or text in pool:
                continue
            pool.append(text)
            if len(pool) >= 3:
                break
    pool.sort(key=lambda item: (abs(len(item) - len(correct)), rng.random()))
    options = [*pool[:3], correct]
    if len(options) < 4:  # 极端数据保护：补足四个不重复选项
        fallback_pool = ["（以上都不是）", "（无此释义）", "（不确定）"]
        for filler in fallback_pool:
            if len(options) >= 4:
                break
            if filler not in options:
                options.append(filler)
    rng.shuffle(options)
    return options


def _select_next_question(
    db: Session,
    session: VocabTestSession,
    state: dict[str, Any],
) -> dict[str, Any]:
    world = _load_world(db)
    answers: list[dict[str, Any]] = state.get("answers") or []
    asked_ids = {int(answer["word_id"]) for answer in answers}
    weights = posterior_distribution(answers)
    theta_mean, _ = posterior_summary(weights)
    infos = _band_information(weights, world["by_level"])
    rng = random.Random(f"{session.id}:{len(answers)}")

    # 按期望 Fisher 信息从高到低尝试各等级，选信息量最大且仍有未考题目的等级
    ordered_levels = sorted(infos, key=lambda lv: (-infos[lv], lv))
    picked: dict[str, Any] | None = None
    for level in ordered_levels:
        candidates = [
            item for item in world["by_level"].get(level, [])
            if item["id"] not in asked_ids
        ]
        if not candidates:
            continue
        candidates.sort(key=lambda item: abs(item["difficulty"] - theta_mean))
        # 在最接近当前能力的前 8 个词里随机挑一个，避免每次顺序固定
        top = candidates[:8]
        picked = rng.choice(top)
        break
    if picked is None:
        raise ValueError("词库里的官方单词不足，无法继续出题")

    word = db.query(Word).filter(Word.id == picked["id"]).first()
    if not word:
        raise ValueError("题目单词不存在")
    options = _build_options(db, word, rng)
    return {
        "word_id": word.id,
        "word": word.word,
        "options": options,
        "index": len(answers) + 1,
        "total": int(state.get("length") or session.length),
    }


def _weighted_quantile(weights: list[float], values: list[float], q: float) -> float:
    acc = 0.0
    for weight, value in zip(weights, values):
        acc += weight
        if acc >= q:
            return value
    return values[-1]


def _round_preserve_sum(raw: list[float], target: int, limits: list[int]) -> list[int]:
    """四舍五入并把舍入误差补到余数最大的项，保证分项之和等于总词汇量。"""
    floors = [int(math.floor(max(0.0, value))) for value in raw]
    remainders = [max(0.0, value) - floor for value, floor in zip(raw, floors)]
    need = target - sum(floors)
    order = sorted(range(len(raw)), key=lambda idx: remainders[idx], reverse=True)
    for index in order:
        if need <= 0:
            break
        if floors[index] < limits[index]:
            floors[index] += 1
            need -= 1
    if need > 0:
        for index in range(len(floors)):
            add = min(need, limits[index] - floors[index])
            floors[index] += max(0, add)
            need -= max(0, add)
            if need <= 0:
                break
    return floors


def _level_label(total: int) -> str:
    if total < 1500:
        return "入门起步"
    if total < 3000:
        return "四级基础"
    if total < 4500:
        return "四级熟练"
    if total < 6000:
        return "六级水平"
    if total < 8000:
        return "托福/雅思进阶"
    return "高阶词汇达人"


def compute_result(state: dict[str, Any], world: dict[str, Any], session_id: int) -> dict[str, Any]:
    answers: list[dict[str, Any]] = state.get("answers") or []
    weights = posterior_distribution(answers)
    theta_mean, theta_sd = posterior_summary(weights)

    levels = sorted(world["hist"].keys())
    level_theta_values: dict[int, list[float]] = {}
    for level in levels:
        bins = world["hist"][level]
        values: list[float] = []
        for theta in THETA_GRID:
            known = 0.0
            for difficulty, count in bins.items():
                known += count * _sigmoid(theta - difficulty)
            values.append(known)
        level_theta_values[level] = values

    total_by_theta = [
        sum(level_theta_values[level][index] for level in levels)
        for index in range(len(THETA_GRID))
    ]
    estimated_total = sum(weight * value for weight, value in zip(weights, total_by_theta))
    ci_low = _weighted_quantile(weights, total_by_theta, 0.025)
    ci_high = _weighted_quantile(weights, total_by_theta, 0.975)

    raw_known: list[float] = []
    level_totals: list[int] = []
    for level in levels:
        raw_known.append(
            sum(weight * value for weight, value in zip(weights, level_theta_values[level]))
        )
        level_totals.append(len(world["by_level"][level]))

    total_int = int(round(estimated_total))
    rounded_known = _round_preserve_sum(raw_known, total_int, level_totals)
    breakdown = []
    rates: dict[int, float] = {}
    for index, level in enumerate(levels):
        total = level_totals[index]
        rate = rounded_known[index] / total if total else 0.0
        rates[level] = rate
        breakdown.append({
            "level": level,
            "name": LEVEL_NAMES.get(level, f"Lv.{level}"),
            "total": total,
            "estimated_known": rounded_known[index],
            "rate": round(rate, 4),
        })

    recommended_level = min(rates, key=lambda lv: (abs(rates[lv] - 0.5), lv)) if rates else 3
    label = _level_label(total_int)
    wrong_words = [
        {
            "word": answer.get("word"),
            "meaning": answer.get("meaning"),
            "level": answer.get("level"),
        }
        for answer in answers
        if not answer.get("correct")
    ]
    correct_count = sum(1 for answer in answers if answer.get("correct"))
    return {
        "session_id": session_id,
        "estimated_vocabulary": total_int,
        "ci_low": int(round(max(0.0, min(estimated_total, ci_low)))),
        "ci_high": int(round(max(0.0, ci_high))),
        "theta": round(theta_mean, 2),
        "theta_sd": round(theta_sd, 2),
        "correct_count": correct_count,
        "total_questions": len(answers),
        "accuracy": round(correct_count / len(answers), 3) if answers else 0.0,
        "level_label": label,
        "recommended_level": recommended_level,
        "recommended_level_name": LEVEL_NAMES.get(recommended_level, f"Lv.{recommended_level}"),
        "breakdown": breakdown,
        "wrong_words": wrong_words,
        "algorithm": "bayesian-3pl-irt-grid-v1",
    }


def start_test(db: Session, user_id: int, length: int = 15) -> dict[str, Any]:
    length = max(10, min(int(length), 20))
    session = VocabTestSession(user_id=user_id, length=length, status="active", state="{}")
    db.add(session)
    db.flush()
    state: dict[str, Any] = {"length": length, "answers": [], "current": None}
    question = _select_next_question(db, session, state)
    state["current"] = question
    session.state = json.dumps(state, ensure_ascii=False)
    db.commit()
    db.refresh(session)
    return {
        "session_id": session.id,
        "total": length,
        "question": question,
    }


def answer_question(
    db: Session,
    user_id: int,
    session_id: int,
    word_id: int,
    selected: str,
) -> dict[str, Any]:
    session = db.query(VocabTestSession).filter(
        VocabTestSession.id == session_id,
        VocabTestSession.user_id == user_id,
    ).first()
    if not session:
        raise ValueError("测评不存在或无权访问")
    if session.status != "active":
        raise ValueError("本次测评已结束，请重新开始一次测试")
    try:
        state = json.loads(session.state or "{}")
    except Exception:
        state = {}
    current = state.get("current") or {}
    if int(current.get("word_id", 0)) != int(word_id):
        raise ValueError("题目已更新，请刷新当前题目后再作答")

    word = db.query(Word).filter(Word.id == word_id).first()
    if not word:
        raise ValueError("单词不存在")
    correct_meaning = (word.meaning or "").strip()
    selected_text = (selected or "").strip()
    correct = selected_text == correct_meaning
    level = int(word.level or 2)
    difficulty = round(word_difficulty(word.word, level), 4)

    answers: list[dict[str, Any]] = state.get("answers") or []
    answers.append({
        "word_id": word.id,
        "word": word.word,
        "meaning": correct_meaning,
        "level": level,
        "difficulty": difficulty,
        "correct": correct,
        "selected": selected_text[:200],
    })
    state["answers"] = answers
    state["current"] = None

    payload: dict[str, Any] = {
        "session_id": session.id,
        "correct": correct,
        "correct_meaning": correct_meaning,
        "selected": selected_text,
        "word": word.word,
        "answered": len(answers),
        "total": int(state.get("length") or session.length),
        "is_complete": False,
        "next_question": None,
        "result": None,
    }

    if len(answers) >= int(state.get("length") or session.length):
        world = _load_world(db)
        result = compute_result(state, world, session.id)
        session.status = "completed"
        session.result = json.dumps(result, ensure_ascii=False)
        session.state = json.dumps(state, ensure_ascii=False)
        session.completed_at = func.current_timestamp()
        db.commit()
        payload["is_complete"] = True
        payload["result"] = result
        return payload

    question = _select_next_question(db, session, state)
    state["current"] = question
    session.state = json.dumps(state, ensure_ascii=False)
    db.commit()
    payload["next_question"] = question
    return payload


def get_result(db: Session, user_id: int, session_id: int) -> dict[str, Any]:
    session = db.query(VocabTestSession).filter(
        VocabTestSession.id == session_id,
        VocabTestSession.user_id == user_id,
    ).first()
    if not session:
        raise ValueError("测评不存在或无权访问")
    if session.status != "completed" or not session.result:
        raise ValueError("测试还未完成，请继续作答")
    return json.loads(session.result)


def _serialize_book(book: VocabBook, word_count: int) -> dict[str, Any]:
    try:
        meta = json.loads(book.meta) if book.meta else {}
    except Exception:
        meta = {}
    return {
        "id": book.id,
        "name": book.name,
        "description": book.description,
        "kind": book.kind or "custom",
        "meta": meta,
        "word_count": word_count,
        "created_at": book.created_at,
    }


def generate_vocab_book(
    db: Session,
    user_id: int,
    session_id: int,
    size: int = 40,
    title: str | None = None,
) -> dict[str, Any]:
    session = db.query(VocabTestSession).filter(
        VocabTestSession.id == session_id,
        VocabTestSession.user_id == user_id,
    ).first()
    if not session:
        raise ValueError("测评不存在或无权访问")
    if session.status != "completed" or not session.result:
        raise ValueError("请先完成词汇量测试再生成专属词库")

    size = max(20, min(int(size), 80))
    result = json.loads(session.result)
    theta = float(result.get("theta", PRIOR_MEAN))
    world = _load_world(db)
    try:
        state = json.loads(session.state or "{}")
    except Exception:
        state = {}
    answers: list[dict[str, Any]] = state.get("answers") or []
    asked_ids = {int(answer["word_id"]) for answer in answers}
    wrong_ids = [int(answer["word_id"]) for answer in answers if not answer.get("correct")]

    selected_words: list[Word] = []
    seen_ids: set[int] = set()
    if wrong_ids:
        wrong_map = {
            word.id: word
            for word in db.query(Word).filter(Word.id.in_(wrong_ids)).all()
        }
        for word_id in wrong_ids:
            if len(selected_words) >= size:
                break
            word = wrong_map.get(word_id)
            if word and word.id not in seen_ids:
                selected_words.append(word)
                seen_ids.add(word.id)

    remaining = size - len(selected_words)
    if remaining > 0:
        scored: list[tuple[float, int, int]] = []
        for item in world["words"]:
            if item["id"] in asked_ids or item["id"] in seen_ids:
                continue
            known_prob = _sigmoid(theta - float(item["difficulty"]))
            closeness = abs(known_prob - TARGET_KNOWN_PROB)
            tiebreak = int(
                hashlib.md5(f"{session.id}:{item['id']}".encode("utf-8")).hexdigest()[:8], 16
            )
            scored.append((closeness, tiebreak, item["id"]))
        scored.sort()
        chosen_ids = [word_id for _, _, word_id in scored[:remaining]]
        chosen_map = {
            word.id: word
            for word in db.query(Word).filter(Word.id.in_(chosen_ids)).all()
        }
        for word_id in chosen_ids:
            word = chosen_map.get(word_id)
            if word:
                selected_words.append(word)
                seen_ids.add(word.id)

    if not selected_words:
        raise ValueError("官方词库为空，无法生成专属词库")

    total_est = int(result.get("estimated_vocabulary", 0))
    level_label = result.get("level_label") or "专属难度"
    book_name = (title or f"词汇量专属 · {level_label} · 约{total_est}词").strip()[:80]
    wrong_count = min(len(wrong_ids), len(selected_words))
    frontier_count = len(selected_words) - wrong_count

    composition = {
        "generated_from": "vocab_test",
        "session_id": session.id,
        "estimated_vocabulary": total_est,
        "level_label": level_label,
        "recommended_level": result.get("recommended_level"),
        "theta": theta,
        "ci_low": result.get("ci_low"),
        "ci_high": result.get("ci_high"),
        "wrong_count": wrong_count,
        "frontier_count": frontier_count,
        "target_known_prob": TARGET_KNOWN_PROB,
        "algorithm": "vocab-test-frontier-i+1-v1",
    }
    description = (
        f"根据词汇量测试（约 {total_est} 词，建议练习 {result.get('recommended_level_name', '')}）生成："
        f"{wrong_count} 个本次答错词优先复习 + {frontier_count} 个 i+1 临界难度词（约 42% 认识概率）。"
    )
    book = VocabBook(
        user_id=user_id,
        name=book_name,
        description=description,
        kind="vocab_test",
        meta=json.dumps(composition, ensure_ascii=False),
    )
    db.add(book)
    db.flush()
    for word in selected_words:
        db.add(VocabBookWord(book_id=book.id, word_id=word.id))
    db.commit()
    db.refresh(book)

    return {
        "book": _serialize_book(book, len(selected_words)),
        "composition": composition,
        "words": [
            {
                "id": word.id,
                "word": word.word,
                "meaning": word.meaning,
                "phonetic": word.phonetic,
                "level": word.level,
                "category": word.category,
                "example": word.example,
            }
            for word in selected_words
        ],
    }
