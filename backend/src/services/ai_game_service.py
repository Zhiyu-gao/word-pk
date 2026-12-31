"""AI 对战 / AI 闯关的公共逻辑：出题、AI 作答、关卡种子。

两套玩法刻意分开：
- AI 对战：apply_ai_turn 调用本地大模型真实作答（Qwen3.5-4B），模型不可用时才降级为规则兜底；
- AI 闯关：apply_rule_ai_turn 纯规则引擎，不请求任何模型，按关卡等级配置（思考时间、手滑率）判分。
"""
from __future__ import annotations

import random

from sqlalchemy import or_
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

from ..database import SessionLocal
from ..models.ai_game import AIStage
from ..models.word import Word
from ..services.ai_service import AI_LEVELS, ask_ai_choice
from ..services.word_service import get_random_words_by_source

TIME_LIMIT = 13

AI_STAGE_DEFINITIONS = [
    # 关卡号, 名称, 描述, Boss 名, AI 等级, 词库等级, 题数, 过关正确数, 首通奖励
    (1, "词汇小径", "CET4 基础词热身，答对 3 题即可过关", "见习词灵·小Q", 1, 1, 5, 3, 20),
    (2, "晨读草地", "晨读里的常用词，稳住节奏就能赢", "晨读词灵·阿芽", 1, 1, 5, 3, 25),
    (3, "词根溪谷", "CET4 核心词，AI 开始认真了", "学徒词灵·小墨", 2, 2, 5, 3, 30),
    (4, "例句丛林", "核心词汇加强，别被形近义近的选项骗到", "丛林词灵·阿棘", 2, 2, 5, 3, 40),
    (5, "六级山道", "CET6 词汇登场，答对 3 题才能过关", "山道词灵·岚", 3, 3, 5, 3, 50),
    (6, "同义迷宫", "CET6 进阶关，必须答对 4 题", "迷宫词灵·弥诺", 3, 3, 5, 4, 60),
    (7, "托福雪原", "TOEFL 词汇，AI 手滑明显减少", "雪原考官·霜", 4, 4, 5, 4, 80),
    (8, "学术高塔", "TOEFL 学术词，考的是硬实力", "高塔考官·塔灵", 4, 4, 5, 4, 100),
    (9, "雅思深谷", "IELTS/GRE 难词，AI 几乎不失误", "深谷词魔·黯", 5, 5, 5, 4, 120),
    (10, "词王试炼", "最终试炼，击败词王拿下满星", "词王·试炼", 5, 5, 5, 4, 200),
]


def seed_ai_stages(db: Session | None = None) -> None:
    """幂等写入 10 个关卡配置，并同步已有记录的关卡文案/数值（不覆盖玩家进度）。"""
    own_session = db is None
    db = db or SessionLocal()
    try:
        existing = {stage.stage_number: stage for stage in db.query(AIStage).all()}
        changed = 0
        for (number, name, description, boss_name, ai_level, word_level,
             question_count, pass_correct, reward_points) in AI_STAGE_DEFINITIONS:
            stage = existing.get(number)
            if stage is None:
                db.add(AIStage(
                    stage_number=number,
                    name=name,
                    description=description,
                    boss_name=boss_name,
                    ai_level=ai_level,
                    word_level=word_level,
                    question_count=question_count,
                    pass_correct=pass_correct,
                    reward_points=reward_points,
                    time_limit=TIME_LIMIT,
                ))
                changed += 1
                continue
            fields = {
                "name": name,
                "description": description,
                "boss_name": boss_name,
                "ai_level": ai_level,
                "word_level": word_level,
                "question_count": question_count,
                "pass_correct": pass_correct,
                "reward_points": reward_points,
                "time_limit": TIME_LIMIT,
            }
            for key, value in fields.items():
                if getattr(stage, key) != value:
                    setattr(stage, key, value)
                    changed += 1
        if changed:
            db.commit()
    finally:
        if own_session:
            db.close()


def ai_level_info(level: int) -> dict:
    info = AI_LEVELS.get(level) or AI_LEVELS[1]
    return {
        "level": info["level"],
        "name": info["name"],
        "title": info["title"],
        "desc": info["desc"],
        "think_seconds": info["think_seconds"],
        "slip_rate": info["slip_rate"],
    }


def all_ai_levels() -> list[dict]:
    return [ai_level_info(level) for level in sorted(AI_LEVELS)]


def build_options(db: Session, word: Word, count: int = 4) -> list[str]:
    """构造 4 个互不相同的中文释义选项（正确释义 + 同等级干扰项）。"""
    official_only = or_(Word.category.is_(None), Word.category != "CUSTOM")
    options = [word.meaning]
    candidates = db.query(Word).filter(
        Word.id != word.id,
        Word.level == word.level,
        official_only,
    ).order_by(func.random()).limit(30).all()
    if len(candidates) < 12:
        candidates += db.query(Word).filter(
            Word.id != word.id,
            official_only,
        ).order_by(func.random()).limit(20).all()
    for item in candidates:
        if item.meaning and item.meaning not in options:
            options.append(item.meaning)
        if len(options) >= count:
            break
    random.shuffle(options)
    return options


def apply_ai_turn(word: Word, options: list[str], ai_level: int, time_limit: int = TIME_LIMIT) -> dict:
    """让本地模型答一题，并结合等级参数换算 AI 本题得分。"""
    cfg = AI_LEVELS.get(ai_level) or AI_LEVELS[1]
    decision = ask_ai_choice(word.word, options)
    index = decision["index"]
    source = decision["source"]

    # 低等级 AI 有“手滑”概率：模型答对了也可能选错
    if source == "llm" and cfg["slip_rate"] > 0 and random.random() < cfg["slip_rate"]:
        wrong_indexes = [i for i, option in enumerate(options) if option != word.meaning]
        if wrong_indexes:
            index = random.choice(wrong_indexes)

    ai_answer = options[index]
    ai_correct = ai_answer == word.meaning
    latency_ms = decision["latency_ms"]
    # AI 的剩余时间 = 总时限 - 思考耗时 - 模型真实推理耗时
    time_left = max(0, int(round(time_limit - cfg["think_seconds"] - latency_ms / 1000.0)))
    time_left = min(time_left, time_limit)
    ai_score = (10 + time_left) if ai_correct else 0

    return {
        "answer": ai_answer,
        "correct": ai_correct,
        "score": ai_score,
        "time_left": time_left,
        "latency_ms": latency_ms,
        "source": source,
    }


def rule_ai_status() -> dict:
    """AI 闯关的“守关人”状态：纯规则引擎，不探测/不依赖本地大模型。"""
    return {
        "online": True,
        "enabled": True,
        "engine": "rule",
        "base_url": "",
        "model": "规则引擎",
        "models": [],
    }


def apply_rule_ai_turn(word: Word, options: list[str], ai_level: int, time_limit: int = TIME_LIMIT) -> dict:
    """AI 闯关专用：纯规则判定 Boss 本题作答，不调用大模型。

    规则只有两条，均按关卡等级配置（AI_LEVELS）：
    1) 正确率：以 (1 - slip_rate) 的概率选正确答案，否则从错误选项里随机选一个（“手滑”）；
    2) 用时：固定为配置的 think_seconds，剩余时间 = time_limit - think_seconds，得分 = 答对 ? 10 + 剩余时间 : 0。
    因为不经过模型推理，latency_ms 恒为 0，ai_source 记为 "rule"。
    """
    cfg = AI_LEVELS.get(ai_level) or AI_LEVELS[1]
    if word.meaning in options:
        correct_index = options.index(word.meaning)
    else:
        correct_index = 0
    wrong_indexes = [i for i, option in enumerate(options) if option != word.meaning]

    if wrong_indexes and random.random() < cfg["slip_rate"]:
        index = random.choice(wrong_indexes)
    else:
        index = correct_index

    ai_answer = options[index] if 0 <= index < len(options) else word.meaning
    ai_correct = ai_answer == word.meaning
    time_left = max(0, min(time_limit, int(round(time_limit - cfg["think_seconds"]))))
    ai_score = (10 + time_left) if ai_correct else 0

    return {
        "answer": ai_answer,
        "correct": ai_correct,
        "score": ai_score,
        "time_left": time_left,
        "latency_ms": 0,
        "source": "rule",
    }


def parse_levels(value: str | None, default: list[int] | None = None) -> list[int]:
    if not value:
        return default or []
    result = []
    for item in value.split(","):
        item = item.strip()
        if item.isdigit():
            result.append(int(item))
    return result or (default or [])


def serialize_source_settings(source_mode: str, official_levels: str, book_ids: str | None) -> dict:
    return {
        "source_mode": source_mode or "official",
        "official_levels": parse_levels(official_levels, [1] if (source_mode or "official") in ("official", "mixed") else []),
        "book_ids": parse_levels(book_ids),
    }


def rounds_for_battle(db: Session, user_id: int, count: int, source_mode: str,
                      levels: list[int], book_ids: list[int]) -> list[tuple[Word, list[str]]]:
    words = get_random_words_by_source(
        db,
        user_id=user_id,
        count=count,
        levels=levels,
        source_mode=source_mode,
        book_ids=book_ids,
    )
    return [(word, build_options(db, word)) for word in words]