"""错题本：自动收录、手动录入、错题本出题、AI 错题强化词库生成。"""
from __future__ import annotations

import json
import math
import random
import re
from datetime import datetime

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..models.mistake import UserMistake
from ..models.vocab_book import VocabBook, VocabBookWord
from ..models.word import Word
from ..services.ai_service import AI_ENABLED, chat
from ..services.word_service import official_word_filter

MASTER_STREAK = 2  # 收录后连续答对 2 次，自动标记为已掌握（移出“待巩固”）
LEVEL_NAMES = {1: "CET-4 基础", 2: "CET-4 核心", 3: "CET-6", 4: "TOEFL", 5: "IELTS/GRE"}
SOURCE_LABELS = {
    "ai_battle": "AI 对战",
    "ai_challenge": "AI 闯关",
    "duel": "好友对战",
    "practice": "单人练习",
    "manual": "手动录入",
    "import": "批量导入",
    "ocr": "手写识别",
}


def serialize_mistake(item: UserMistake) -> dict:
    word = item.word
    return {
        "id": item.id,
        "word_id": word.id,
        "word": word.word,
        "phonetic": word.phonetic,
        "meaning": word.meaning,
        "example": word.example,
        "level": word.level,
        "level_name": LEVEL_NAMES.get(word.level, f"Lv.{word.level}"),
        "wrong_count": item.wrong_count or 1,
        "correct_streak": item.correct_streak or 0,
        "mastered": bool(item.mastered),
        "last_wrong_answer": item.last_wrong_answer,
        "last_source": item.last_source,
        "last_source_label": SOURCE_LABELS.get(item.last_source or "", "答题"),
        "created_at": item.created_at,
        "last_wrong_at": item.last_wrong_at,
    }


def record_answer(db: Session, user_id: int | None, word: Word | None, is_correct: bool,
                  user_answer: str | None = None, source: str = "practice") -> str | None:
    """任何模式答完一题后调用：

    - 答错/超时：写入错题本或错误次数 +1，重置掌握进度；
    - 答对且该词已在错题本里：连续答对计数 +1，连续 2 次自动标记已掌握。

    返回 'recorded' / 'mastered' / None。不主动 commit，由调用方统一提交。
    """
    if not user_id or not word:
        return None

    existing = db.query(UserMistake).filter(
        UserMistake.user_id == user_id,
        UserMistake.word_id == word.id,
    ).first()

    if not is_correct:
        if existing:
            existing.wrong_count = (existing.wrong_count or 0) + 1
            existing.mastered = False
            existing.correct_streak = 0
            existing.last_wrong_answer = (user_answer or "（超时）")[:200]
            existing.last_source = source
            existing.last_wrong_at = func.current_timestamp()
            existing.updated_at = func.current_timestamp()
        else:
            db.add(UserMistake(
                user_id=user_id,
                word_id=word.id,
                wrong_count=1,
                correct_streak=0,
                mastered=False,
                last_wrong_answer=(user_answer or "（超时）")[:200],
                last_source=source,
            ))
        return "recorded"

    if existing and not existing.mastered:
        existing.correct_streak = (existing.correct_streak or 0) + 1
        existing.updated_at = func.current_timestamp()
        if existing.correct_streak >= MASTER_STREAK:
            existing.mastered = True
            return "mastered"
    return None


def resolve_word(db: Session, word_text: str, meaning: str | None = None, phonetic: str | None = None,
                 example: str | None = None, level: int | None = None) -> Word:
    normalized = (word_text or "").strip()
    if not normalized:
        raise ValueError("单词不能为空")

    word = db.query(Word).filter(func.lower(Word.word) == normalized.lower()).first()
    if word:
        return word

    if not meaning or not meaning.strip():
        raise ValueError(f"词库里没有「{normalized}」，请同时填写中文释义")

    word = Word(
        word=normalized.lower(),
        meaning=meaning.strip(),
        phonetic=(phonetic or "").strip() or None,
        example=(example or "").strip() or None,
        level=level if level and 1 <= level <= 5 else 2,
        category="CUSTOM",
    )
    db.add(word)
    db.flush()
    return word


def add_manual_mistake(db: Session, user_id: int, word_text: str, meaning: str | None = None,
                       phonetic: str | None = None, example: str | None = None,
                       level: int | None = None, source: str = "manual") -> UserMistake:
    word = resolve_word(db, word_text, meaning, phonetic, example, level)
    existing = db.query(UserMistake).filter(
        UserMistake.user_id == user_id,
        UserMistake.word_id == word.id,
    ).first()
    if existing:
        existing.mastered = False
        existing.correct_streak = 0
        existing.last_source = source
        existing.last_wrong_at = func.current_timestamp()
        existing.updated_at = func.current_timestamp()
        if not existing.last_wrong_answer:
            existing.last_wrong_answer = "手动录入"
        return existing

    item = UserMistake(
        user_id=user_id,
        word_id=word.id,
        wrong_count=1,
        correct_streak=0,
        mastered=False,
        last_wrong_answer="手动录入" if source == "manual" else ("手写识别" if source == "ocr" else "批量导入"),
        last_source=source,
    )
    db.add(item)
    return item


def parse_import_lines(text: str) -> list[tuple[str, str | None]]:
    """解析批量导入文本，每行支持：word,释义 / word 释义 / word - 释义 / 只有 word。"""
    rows: list[tuple[str, str | None]] = []
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        # 去掉行首序号，如 "1. apple,苹果"
        line = re.sub(r"^\d+[\.\)、]\s*", "", line)
        parts = re.split(r"\s*[,，\t]+\s*|\s+[-—:：]\s*|\s+(?=[\u4e00-\u9fff])", line, maxsplit=1)
        word = parts[0].strip()
        meaning = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None
        if word:
            rows.append((word, meaning))
    return rows[:300]


def import_mistakes(db: Session, user_id: int, text: str, source: str = "import") -> dict:
    rows = parse_import_lines(text)
    if not rows:
        raise ValueError("没有识别到任何行，请按「word,中文释义」每行一个填写")

    use_source = source if source in ("import", "ocr") else "import"
    added, failed = 0, []
    for word_text, meaning in rows:
        try:
            add_manual_mistake(db, user_id, word_text, meaning, source=use_source)
            added += 1
        except ValueError as exc:
            failed.append(str(exc))
    db.commit()
    return {"added": added, "failed": failed[:20], "total_lines": len(rows)}


def get_stats(db: Session, user_id: int) -> dict:
    items = db.query(UserMistake).filter(UserMistake.user_id == user_id).all()
    active = [item for item in items if not item.mastered]
    mastered = [item for item in items if item.mastered]
    by_level = {}
    for item in active:
        level = item.word.level if item.word else 2
        by_level[str(level)] = by_level.get(str(level), 0) + 1
    return {
        "total": len(items),
        "active": len(active),
        "mastered": len(mastered),
        "by_level": by_level,
        "master_streak": MASTER_STREAK,
    }


def list_mistakes(db: Session, user_id: int, status_filter: str = "all") -> dict:
    query = db.query(UserMistake).filter(UserMistake.user_id == user_id)
    if status_filter == "active":
        query = query.filter(UserMistake.mastered.is_(False))
    elif status_filter == "mastered":
        query = query.filter(UserMistake.mastered.is_(True))
    items = query.all()
    items.sort(key=lambda item: (
        1 if item.mastered else 0,
        -(item.wrong_count or 0),
        -(item.last_wrong_at.timestamp() if item.last_wrong_at else 0),
    ))
    return {
        "mistakes": [serialize_mistake(item) for item in items],
        "stats": get_stats(db, user_id),
    }


def get_active_mistake_word_ids(db: Session, user_id: int) -> list[int]:
    rows = db.query(UserMistake).filter(UserMistake.user_id == user_id).order_by(
        UserMistake.mastered.asc(),
        UserMistake.wrong_count.desc(),
        UserMistake.last_wrong_at.desc(),
    ).all()
    active = [row.word_id for row in rows if not row.mastered]
    return active or [row.word_id for row in rows]


def set_mastered(db: Session, user_id: int, mistake_id: int, mastered: bool) -> UserMistake | None:
    item = db.query(UserMistake).filter(
        UserMistake.id == mistake_id,
        UserMistake.user_id == user_id,
    ).first()
    if not item:
        return None
    item.mastered = mastered
    item.correct_streak = MASTER_STREAK if mastered else 0
    item.updated_at = func.current_timestamp()
    db.commit()
    db.refresh(item)
    return item


def delete_mistake(db: Session, user_id: int, mistake_id: int) -> bool:
    item = db.query(UserMistake).filter(
        UserMistake.id == mistake_id,
        UserMistake.user_id == user_id,
    ).first()
    if not item:
        return False
    db.delete(item)
    db.commit()
    return True


# ---------------------------------------------------------------- AI 强化词库

def _ai_profile(mistakes: list[UserMistake]) -> dict:
    """让本地模型根据错题分布给一个诊断；失败时退回规则诊断。"""
    weights: dict[int, int] = {}
    for item in mistakes:
        level = item.word.level if item.word else 2
        weights[level] = weights.get(level, 0) + 1
    focus_level = max(weights, key=lambda lv: (weights[lv], -lv)) if weights else 2
    fallback_comment = f"错题集中在 {LEVEL_NAMES.get(focus_level, f'Lv.{focus_level}')}，先用原错题找回手感，再补同难度形近词"

    sample = "、".join(f"{item.word.word}(Lv.{item.word.level})" for item in mistakes[:12])
    level_text = "，".join(f"Lv.{lv} {count} 个" for lv, count in sorted(weights.items()))
    prompt = (
        f"学生英语单词错题分布：{level_text}。错词示例：{sample}。\n"
        "请判断最需要强化的等级（1-5 的整数），并写一句 25 字以内的中文学习建议。"
        '只输出 JSON：{"focus_level": 数字, "comment": "建议"}'
    )
    if not AI_ENABLED:
        return {"focus_level": focus_level, "comment": fallback_comment, "ai_used": False}

    try:
        text, _ = chat(
            [{"role": "system", "content": "你是英语词汇老师，只输出合法 JSON，不要输出其他内容。"},
             {"role": "user", "content": prompt}],
            max_tokens=60,
            temperature=0.2,
            timeout=10,
        )
        match = re.search(r"\{[\s\S]*\}", text or "")
        if not match:
            raise ValueError("no json")
        data = json.loads(match.group(0))
        level = int(data.get("focus_level"))
        if level not in (1, 2, 3, 4, 5):
            level = focus_level
        comment = str(data.get("comment") or "").strip().strip('"“”')
        if not comment or len(comment) > 60:
            comment = fallback_comment
        return {"focus_level": level, "comment": comment, "ai_used": True}
    except Exception:
        return {"focus_level": focus_level, "comment": fallback_comment, "ai_used": False}


def serialize_book(book: VocabBook, word_count: int | None = None) -> dict:
    meta = {}
    try:
        meta = json.loads(book.meta) if book.meta else {}
    except Exception:
        meta = {}
    return {
        "id": book.id,
        "name": book.name,
        "description": book.description,
        "kind": getattr(book, "kind", None) or "custom",
        "word_count": word_count if word_count is not None else len(book.book_words),
        "meta": meta,
        "created_at": book.created_at,
    }


def _mistake_review_priority(row: UserMistake, now: datetime) -> tuple[float, float]:
    """错题复习优先级（越大越该先复习）与艾宾浩斯保持率。

    - 保持率 retention = exp(-Δt / S)：Δt 是距上次答错的天数，S 是记忆稳定度；
      连续答对次数 correct_streak 越多，S 按 2^streak 变长（记得越牢，越不用频繁复习）。
    - 优先级 = 待巩固加权 + (1 - 保持率)*2（快忘了的优先）+ 错误次数加权 log1p(wrong_count)。
    """
    wrong_count = max(1, int(row.wrong_count or 1))
    streak = max(0, min(int(row.correct_streak or 0), 4))
    stability_days = 1.0 * (2 ** streak)
    last_at = row.last_wrong_at or row.updated_at or now
    try:
        delta_days = max(0.0, (now - last_at).total_seconds() / 86400.0)
    except Exception:
        delta_days = 0.0
    retention = math.exp(-delta_days / stability_days)
    priority = (3.0 if not row.mastered else 0.0) + (1.0 - retention) * 2.0 + (1.0 + 0.5 * math.log1p(wrong_count))
    return priority, retention


def generate_bank(db: Session, user_id: int, size: int = 30, fresh_ratio: float = 0.4,
                  title: str | None = None) -> dict:
    """根据错题库生成一个“相应难度”的个性化强化词库（保存为词汇本，可直接用于对战）。

    算法（多因子打分 + MMR 重排，参数见 recommend_service.DEFAULT_PARAMS）：
      1. 复习部分：按遗忘曲线优先级取错题（待巩固 > 快忘了 > 错得多的）；
      2. 强化部分：候选 = 非错题官方词，按错题等级/错误权重分配名额，
         每个候选得分 = 0.55 * 词形相似度（编辑距离+2-gram+前后缀+同根）
                     + 0.35 * 难度拟合度（高斯核把词频拉向错题平均词频）
                   再 - 0.30 * 与已选强化词的最大相似度（MMR 多样性惩罚），贪心选出；
      3. 打分明细写入 book.meta.recommendations，便于解释“为什么推荐这个词”。
    """
    from ..services.recommend_service import (
        DEFAULT_PARAMS,
        level_quotas,
        select_personalized_words,
        zipf_of,
    )

    size = max(10, min(int(size), 100))
    fresh_ratio = max(0.0, min(float(fresh_ratio), 0.8))

    rows = db.query(UserMistake).filter(UserMistake.user_id == user_id).all()
    if not rows:
        raise ValueError("错题本还是空的，先答错几题或手动录入几道错题吧")

    now = datetime.now()
    scored_rows = []
    for row in rows:
        priority, retention = _mistake_review_priority(row, now)
        scored_rows.append((priority, retention, row))
    scored_rows.sort(key=lambda item: (-item[0], item[2].id))
    rows = [item[2] for item in scored_rows]

    active_rows = [row for row in rows if not row.mastered] or rows

    if fresh_ratio <= 0:
        taken = active_rows[:size]
    else:
        reserve = max(1, int(round(size * fresh_ratio)))
        take_limit = max(1, size - reserve)
        taken = active_rows[:take_limit]

    pool_word_ids = {row.word_id for row in rows}
    taken_ids = {row.word_id for row in taken}
    fresh_slots = size - len(taken) if fresh_ratio > 0 else 0

    # 错题锚点：权重 = (1 + 0.5*ln(错误次数+1)) * (未掌握 1.3 倍)
    anchors: list[dict] = []
    for row in taken:
        if not row.word:
            continue
        wrong_count = max(1, int(row.wrong_count or 1))
        weight = (1.0 + 0.5 * math.log1p(wrong_count)) * (1.0 if row.mastered else 1.3)
        anchors.append({"word": row.word.word, "weight": round(weight, 3)})
    if not anchors:
        anchors = [{"word": row.word.word, "weight": 1.0} for row in taken if row.word]

    # 目标难度：错题锚点的加权平均 zipf 词频
    if anchors:
        total_anchor_weight = sum(a["weight"] for a in anchors)
        target_zipf = sum(zipf_of(a["word"]) * a["weight"] for a in anchors) / total_anchor_weight
    else:
        target_zipf = 4.0

    # 按错题等级分布（用错误权重加权，而非简单计数）分配强化词名额
    level_weights: dict[int, float] = {}
    for row in taken:
        level = row.word.level if row.word else 2
        wrong_count = max(1, int(row.wrong_count or 1))
        w = (1.0 + 0.5 * math.log1p(wrong_count)) * (1.0 if row.mastered else 1.3)
        level_weights[level] = level_weights.get(level, 0.0) + w
    if not level_weights:
        level_weights = {2: 1.0}

    fresh_words: list[Word] = []
    recommendations: list[dict] = []
    if fresh_slots > 0:
        candidates = [
            {"id": wid, "word": word_text, "level": int(level or 1)}
            for wid, word_text, level in db.query(Word.id, Word.word, Word.level)
            .filter(official_word_filter()).all()
            if wid not in pool_word_ids
        ]
        quotas = level_quotas({lv: int(round(w * 10)) for lv, w in level_weights.items()}, fresh_slots)
        chosen: list[dict] = []
        chosen_ids: set[int] = set(taken_ids)
        # 先在按权重分配的等级里选；某等级词不够时，再把缺口摊到其他等级
        for _round in range(3):
            missing = fresh_slots - len(chosen)
            if missing <= 0:
                break
            if _round == 0:
                round_quotas = quotas
            else:
                avail_by_level: dict[int, int] = {}
                for cand in candidates:
                    if cand["id"] not in chosen_ids:
                        avail_by_level[cand["level"]] = avail_by_level.get(cand["level"], 0) + 1
                round_quotas = level_quotas(avail_by_level, missing)
                if not round_quotas:
                    break
            pool = [c for c in candidates if c["id"] not in chosen_ids]
            picked = select_personalized_words(pool, anchors, round_quotas, target_zipf)
            if not picked:
                break
            picked = sorted(picked, key=lambda x: -x["score"])[:missing]
            chosen.extend(picked)
            chosen_ids.update(item["id"] for item in picked)

        recommendations = chosen
        if chosen:
            words_map = {word.id: word for word in db.query(Word).filter(Word.id.in_([c["id"] for c in chosen])).all()}
            fresh_words = [words_map[c["id"]] for c in chosen if c["id"] in words_map]

    mistake_words = [row.word for row in taken if row.word is not None]
    all_words: list[Word] = []
    seen: set[int] = set()
    for word in [*mistake_words, *fresh_words]:
        if word.id not in seen:
            seen.add(word.id)
            all_words.append(word)
    random.shuffle(all_words)

    profile = _ai_profile(taken)
    focus_level = profile["focus_level"]
    level_text = "、".join(f"Lv.{lv}×{count}" for lv, count in sorted(level_weights.items()))
    book_name = (title or f"AI 错题强化 · {LEVEL_NAMES.get(focus_level, 'Lv.' + str(focus_level))}").strip()[:80]
    composition = {
        "mistake_count": len(mistake_words),
        "fresh_count": len(fresh_words),
        "total": len(all_words),
        "focus_level": focus_level,
        "level_mix": {str(lv): count for lv, count in sorted(level_weights.items())},
        "comment": profile["comment"],
        "ai_used": profile["ai_used"],
        # 以下为个性化推荐算法 v2 的可解释信息
        "algorithm": "multi-factor-mmr-v2",
        "target_zipf": round(target_zipf, 2),
        "params": {k: DEFAULT_PARAMS[k] for k in ("alpha", "beta", "gamma", "sigma")},
        "anchors": anchors[:12],
        "recommendations": [
            {
                "word": item["word"],
                "level": item["level"],
                "score": item["score"],
                "similarity": item["similarity"],
                "difficulty_fit": item["difficulty_fit"],
                "redundancy": item["redundancy"],
            }
            for item in recommendations
        ],
    }
    description = (
        f"{composition['mistake_count']} 个错题 + {composition['fresh_count']} 个同难度强化词"
        f"（错题分布：{level_text}）｜{profile['comment']}"
    )

    book = VocabBook(
        user_id=user_id,
        name=book_name,
        description=description,
        kind="ai_generated",
        meta=json.dumps(composition, ensure_ascii=False),
    )
    db.add(book)
    db.flush()
    for word in all_words:
        db.add(VocabBookWord(book_id=book.id, word_id=word.id))
    db.commit()
    db.refresh(book)

    return {
        "book": serialize_book(book, word_count=len(all_words)),
        "composition": composition,
        "words": [
            {"id": w.id, "word": w.word, "meaning": w.meaning, "phonetic": w.phonetic, "level": w.level}
            for w in all_words
        ],
    }


def list_generated_books(db: Session, user_id: int) -> list[dict]:
    books = db.query(VocabBook).filter(
        VocabBook.user_id == user_id,
        VocabBook.kind == "ai_generated",
    ).order_by(VocabBook.id.desc()).limit(10).all()
    result = []
    for book in books:
        count = db.query(VocabBookWord).filter(VocabBookWord.book_id == book.id).count()
        result.append(serialize_book(book, word_count=count))
    return result