from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

from ..database import get_db
from ..models.ai_game import (
    AIBattle,
    AIBattleRound,
    AIStage,
    AIStageProgress,
    AIStageRun,
    AIStageRunRound,
)
from ..models.vocab_book import VocabBook
from ..models.word import Word
from ..services import matchmaking_service as mm
from ..services.ai_game_service import (
    TIME_LIMIT,
    ai_level_info,
    all_ai_levels,
    apply_ai_turn,
    apply_rule_ai_turn,
    build_options,
    rule_ai_status,
    seed_ai_stages,
    serialize_source_settings,
)
from ..services.ai_service import generate_comment, get_ai_status
from ..services.mistake_service import record_answer as record_mistake_answer
from ..services.word_service import get_random_words_by_source
from .auth import get_current_user

router = APIRouter()


class AIBattleStartRequest(BaseModel):
    ai_level: int = Field(1, ge=1, le=5, description="AI 难度 1-5")
    source_mode: str = Field("official", pattern="^(official|custom|mixed|mistakes)$")
    official_levels: list[int] = Field(default_factory=lambda: [1])
    book_ids: list[int] = Field(default_factory=list)


class AIAnswerRequest(BaseModel):
    round_number: int = Field(..., ge=1)
    answer: Optional[str] = Field(None, description="选中的中文释义，空值表示超时")
    time_left: int = Field(0, ge=0, le=TIME_LIMIT)


def normalize_settings(request: AIBattleStartRequest) -> AIBattleStartRequest:
    levels = sorted({level for level in request.official_levels if 1 <= level <= 5})
    book_ids = sorted({book_id for book_id in request.book_ids if book_id > 0})
    if request.source_mode in ("official", "mixed") and not levels:
        levels = [1]
    if request.source_mode == "official":
        book_ids = []
    if request.source_mode == "custom":
        levels = []
    if request.source_mode == "mistakes":
        levels = []
        book_ids = []
    return AIBattleStartRequest(
        ai_level=request.ai_level,
        source_mode=request.source_mode,
        official_levels=levels,
        book_ids=book_ids,
    )


def check_owned_books(db: Session, user_id: int, settings: AIBattleStartRequest) -> None:
    if settings.source_mode in ("custom", "mixed") and settings.book_ids:
        owned = db.query(VocabBook).filter(
            VocabBook.user_id == user_id,
            VocabBook.id.in_(settings.book_ids),
        ).count()
        if owned != len(settings.book_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="只能使用自己的词汇本",
            )


def serialize_round(round_item: AIBattleRound | AIStageRunRound) -> dict:
    answered = round_item.user_answer is not None
    return {
        "round_number": round_item.round_number,
        "word": round_item.word.word,
        "phonetic": round_item.word.phonetic,
        "level": round_item.word.level,
        "options": json.loads(round_item.options),
        "answered": answered,
        "meaning": round_item.word.meaning if answered else None,
        "example": round_item.word.example if answered else None,
        "user_answer": round_item.user_answer,
        "user_correct": bool(round_item.user_correct),
        "user_score": round_item.user_score or 0,
        "ai_answer": round_item.ai_answer,
        "ai_correct": bool(round_item.ai_correct),
        "ai_score": round_item.ai_score or 0,
        "ai_latency_ms": round_item.ai_latency_ms or 0,
        "ai_source": round_item.ai_source,
    }


def serialize_battle(battle: AIBattle) -> dict:
    settings = serialize_source_settings(battle.source_mode, battle.official_levels, battle.book_ids)
    return {
        "battle_id": battle.id,
        "status": battle.status,
        "ai_level": battle.ai_level,
        "ai_name": battle.ai_name,
        "ai_title": battle.ai_title,
        "ai": ai_level_info(battle.ai_level),
        "settings": settings,
        "time_limit": TIME_LIMIT,
        "question_count": battle.question_count,
        "user_score": battle.user_score or 0,
        "ai_score": battle.ai_score or 0,
        "winner": battle.winner,
        "ai_comment": battle.ai_comment,
        "rounds": [serialize_round(item) for item in battle.rounds],
        "created_at": battle.created_at,
        "completed_at": battle.completed_at,
    }


def serialize_run(run: AIStageRun) -> dict:
    stage = run.stage
    return {
        "run_id": run.id,
        "status": run.status,
        "stage": serialize_stage(stage),
        "score": run.score or 0,
        "correct_count": run.correct_count or 0,
        "ai_score": run.ai_score or 0,
        "ai_correct_count": run.ai_correct_count or 0,
        "stars": run.stars or 0,
        "cleared": bool(run.cleared),
        "reward_granted": run.reward_granted or 0,
        "ai_comment": run.ai_comment,
        "rounds": [serialize_round(item) for item in run.rounds],
        "created_at": run.created_at,
        "completed_at": run.completed_at,
    }


def serialize_stage(stage: AIStage, progress: AIStageProgress | None = None, unlocked: bool = True) -> dict:
    return {
        "id": stage.id,
        "stage_number": stage.stage_number,
        "name": stage.name,
        "description": stage.description,
        "boss_name": stage.boss_name,
        "ai_level": stage.ai_level,
        "ai": ai_level_info(stage.ai_level),
        "word_level": stage.word_level,
        "question_count": stage.question_count,
        "pass_correct": stage.pass_correct,
        "reward_points": stage.reward_points,
        "time_limit": stage.time_limit or TIME_LIMIT,
        "unlocked": unlocked,
        "progress": {
            "cleared": bool(progress.cleared) if progress else False,
            "stars": progress.stars if progress else 0,
            "best_score": progress.best_score if progress else 0,
            "best_correct": progress.best_correct if progress else 0,
            "best_ai_score": progress.best_ai_score if progress else 0,
            "attempts": progress.attempts if progress else 0,
        },
    }


def start_new_rounds(db: Session, words_with_options: list[tuple[Word, list[str]]], time_limit: int = TIME_LIMIT):
    if not words_with_options:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="这个设置里没有可用单词")


@router.get("/status")
def ai_status():
    info = get_ai_status(force=True)
    return {
        "success": True,
        "data": {
            **info,
            "levels": all_ai_levels(),
            "time_limit": TIME_LIMIT,
        },
    }


# ---------------------------------------------------------------- AI 对战

@router.post("/battle/start")
def start_ai_battle(
    request: AIBattleStartRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = normalize_settings(request)
    check_owned_books(db, user.id, settings)

    words = get_random_words_by_source(
        db,
        user_id=user.id,
        count=10,
        levels=settings.official_levels,
        source_mode=settings.source_mode,
        book_ids=settings.book_ids,
    )
    start_new_rounds(db, [(w, []) for w in words])

    level = ai_level_info(settings.ai_level)
    battle = AIBattle(
        user_id=user.id,
        ai_level=settings.ai_level,
        ai_name=level["name"],
        ai_title=level["title"],
        source_mode=settings.source_mode,
        official_levels=",".join(str(item) for item in settings.official_levels),
        book_ids=",".join(str(item) for item in settings.book_ids) or None,
        status="in_progress",
        question_count=len(words),
    )
    db.add(battle)
    db.flush()

    for index, word in enumerate(words, 1):
        db.add(AIBattleRound(
            battle_id=battle.id,
            round_number=index,
            word_id=word.id,
            options=json.dumps(build_options(db, word), ensure_ascii=False),
        ))
    db.commit()
    db.refresh(battle)
    return {"success": True, "message": "AI 对战已开始", "data": serialize_battle(battle)}


@router.post("/battle/{battle_id}/answer")
def answer_ai_battle(
    battle_id: int,
    request: AIAnswerRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    battle = db.query(AIBattle).filter(AIBattle.id == battle_id, AIBattle.user_id == user.id).first()
    if not battle:
        raise HTTPException(status_code=404, detail="对战不存在")
    if battle.status != "in_progress":
        raise HTTPException(status_code=400, detail="对战已经结束")
    round_item = db.query(AIBattleRound).filter(
        AIBattleRound.battle_id == battle.id,
        AIBattleRound.round_number == request.round_number,
    ).first()
    if not round_item:
        raise HTTPException(status_code=404, detail="回合不存在")
    if round_item.user_answer is not None:
        raise HTTPException(status_code=400, detail="该回合已作答")

    selected = (request.answer or "").strip()
    options = json.loads(round_item.options)
    user_correct = bool(selected) and selected == round_item.word.meaning
    time_left = max(0, min(request.time_left, TIME_LIMIT))
    user_score = (10 + time_left) if user_correct else 0

    round_item.user_answer = selected or "（超时）"
    round_item.user_correct = 1 if user_correct else 0
    round_item.user_score = user_score

    ai_turn = apply_ai_turn(round_item.word, options, battle.ai_level)
    round_item.ai_answer = ai_turn["answer"]
    round_item.ai_correct = 1 if ai_turn["correct"] else 0
    round_item.ai_score = ai_turn["score"]
    round_item.ai_latency_ms = ai_turn["latency_ms"]
    round_item.ai_source = ai_turn["source"]

    record_mistake_answer(db, user.id, round_item.word, user_correct, selected or None, source="ai_battle")

    battle.user_score = (battle.user_score or 0) + user_score
    battle.ai_score = (battle.ai_score or 0) + ai_turn["score"]

    all_rounds = db.query(AIBattleRound).filter(AIBattleRound.battle_id == battle.id).all()
    completed = all(item.user_answer is not None for item in all_rounds)

    if completed:
        battle.status = "completed"
        battle.completed_at = func.current_timestamp()
        if battle.user_score > battle.ai_score:
            battle.winner = "user"
        elif battle.ai_score > battle.user_score:
            battle.winner = "ai"
        else:
            battle.winner = "draw"

        user.total_score = (user.total_score or 0) + battle.user_score
        user.total_games = (user.total_games or 0) + 1
        if battle.winner == "user":
            user.win_count = (user.win_count or 0) + 1
            user.streak = (user.streak or 0) + 1
        elif battle.winner == "ai":
            user.streak = 0

        battle.ai_comment = generate_comment(
            battle.ai_title or battle.ai_name,
            battle.winner,
            battle.user_score,
            battle.ai_score,
            sum(1 for item in all_rounds if item.user_correct),
            len(all_rounds),
        )
        # AI 对战同样计入 Elo：AI 等级折算固定分（Lv1 980 ~ Lv5 1500）
        mm.apply_ai_battle_elo(db, user.id, battle.ai_level, battle.winner)

    db.commit()

    return {
        "success": True,
        "data": {
            "battle_id": battle.id,
            "round_number": round_item.round_number,
            "correct_meaning": round_item.word.meaning,
            "example": round_item.word.example,
            "user": {
                "answer": selected or None,
                "correct": user_correct,
                "score": user_score,
                "time_left": time_left,
                "timed_out": not bool(selected),
            },
            "ai": {
                "answer": ai_turn["answer"],
                "correct": ai_turn["correct"],
                "score": ai_turn["score"],
                "time_left": ai_turn["time_left"],
                "latency_ms": ai_turn["latency_ms"],
                "source": ai_turn["source"],
            },
            "user_score": battle.user_score,
            "ai_score": battle.ai_score,
            "status": battle.status,
            "is_completed": completed,
            "winner": battle.winner,
            "ai_comment": battle.ai_comment,
        },
    }


@router.get("/battle/active")
def active_ai_battle(user=Depends(get_current_user), db: Session = Depends(get_db)):
    battle = db.query(AIBattle).filter(
        AIBattle.user_id == user.id,
        AIBattle.status == "in_progress",
    ).order_by(AIBattle.id.desc()).first()
    return {"success": True, "data": serialize_battle(battle) if battle else None}


@router.get("/battle/history")
def ai_battle_history(user=Depends(get_current_user), db: Session = Depends(get_db)):
    battles = db.query(AIBattle).filter(
        AIBattle.user_id == user.id,
        AIBattle.status == "completed",
    ).order_by(AIBattle.id.desc()).limit(10).all()
    return {
        "success": True,
        "data": [
            {
                "battle_id": item.id,
                "ai_level": item.ai_level,
                "ai_name": item.ai_name,
                "ai_title": item.ai_title,
                "user_score": item.user_score,
                "ai_score": item.ai_score,
                "winner": item.winner,
                "completed_at": item.completed_at,
            }
            for item in battles
        ],
    }


@router.get("/battle/{battle_id}")
def get_ai_battle(battle_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    battle = db.query(AIBattle).filter(AIBattle.id == battle_id, AIBattle.user_id == user.id).first()
    if not battle:
        raise HTTPException(status_code=404, detail="对战不存在")
    return {"success": True, "data": serialize_battle(battle)}


# ---------------------------------------------------------------- AI 闯关

def get_stage_progress_map(db: Session, user_id: int) -> dict[int, AIStageProgress]:
    rows = db.query(AIStageProgress).filter(AIStageProgress.user_id == user_id).all()
    return {row.stage_id: row for row in rows}


@router.get("/challenge/stages")
def list_ai_stages(user=Depends(get_current_user), db: Session = Depends(get_db)):
    seed_ai_stages(db)
    stages = db.query(AIStage).order_by(AIStage.stage_number).all()
    progress_map = get_stage_progress_map(db, user.id)
    result = []
    previous_cleared = True
    for stage in stages:
        progress = progress_map.get(stage.id)
        unlocked = stage.stage_number == 1 or previous_cleared
        result.append(serialize_stage(stage, progress, unlocked))
        previous_cleared = bool(progress and progress.cleared)
    return {"success": True, "data": {"ai": rule_ai_status(), "stages": result}}


@router.post("/challenge/stages/{stage_id}/start")
def start_ai_stage(stage_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    seed_ai_stages(db)
    stage = db.query(AIStage).filter(AIStage.id == stage_id).first()
    if not stage:
        raise HTTPException(status_code=404, detail="关卡不存在")

    progress_map = get_stage_progress_map(db, user.id)
    previous = db.query(AIStage).filter(AIStage.stage_number == stage.stage_number - 1).first()
    if stage.stage_number > 1:
        previous_progress = progress_map.get(previous.id) if previous else None
        if not (previous_progress and previous_progress.cleared):
            raise HTTPException(status_code=403, detail="请先通关上一关")

    words = get_random_words_by_source(
        db,
        user_id=user.id,
        count=stage.question_count,
        levels=[stage.word_level],
        source_mode="official",
    )
    start_new_rounds(db, [(w, []) for w in words])

    run = AIStageRun(user_id=user.id, stage_id=stage.id, status="in_progress", ai_score=0)
    db.add(run)
    db.flush()
    for index, word in enumerate(words, 1):
        db.add(AIStageRunRound(
            run_id=run.id,
            round_number=index,
            word_id=word.id,
            options=json.dumps(build_options(db, word), ensure_ascii=False),
        ))
    db.commit()
    db.refresh(run)
    return {"success": True, "message": "闯关开始", "data": serialize_run(run)}


@router.post("/challenge/runs/{run_id}/answer")
def answer_ai_stage(
    run_id: int,
    request: AIAnswerRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.query(AIStageRun).filter(AIStageRun.id == run_id, AIStageRun.user_id == user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="闯关记录不存在")
    if run.status != "in_progress":
        raise HTTPException(status_code=400, detail="本次闯关已结束")

    round_item = db.query(AIStageRunRound).filter(
        AIStageRunRound.run_id == run.id,
        AIStageRunRound.round_number == request.round_number,
    ).first()
    if not round_item:
        raise HTTPException(status_code=404, detail="回合不存在")
    if round_item.user_answer is not None:
        raise HTTPException(status_code=400, detail="该回合已作答")

    stage = run.stage
    time_limit = stage.time_limit or TIME_LIMIT
    selected = (request.answer or "").strip()
    options = json.loads(round_item.options)
    user_correct = bool(selected) and selected == round_item.word.meaning
    time_left = max(0, min(request.time_left, time_limit))
    user_score = (10 + time_left) if user_correct else 0

    round_item.user_answer = selected or "（超时）"
    round_item.user_correct = 1 if user_correct else 0
    round_item.user_score = user_score

    ai_turn = apply_rule_ai_turn(round_item.word, options, stage.ai_level, time_limit=time_limit)
    round_item.ai_answer = ai_turn["answer"]
    round_item.ai_correct = 1 if ai_turn["correct"] else 0
    round_item.ai_score = ai_turn["score"]
    round_item.ai_latency_ms = ai_turn["latency_ms"]
    round_item.ai_source = ai_turn["source"]

    record_mistake_answer(db, user.id, round_item.word, user_correct, selected or None, source="ai_challenge")

    run.score = (run.score or 0) + user_score
    run.correct_count = (run.correct_count or 0) + (1 if user_correct else 0)
    run.ai_score = (run.ai_score or 0) + ai_turn["score"]
    run.ai_correct_count = (run.ai_correct_count or 0) + (1 if ai_turn["correct"] else 0)

    all_rounds = db.query(AIStageRunRound).filter(AIStageRunRound.run_id == run.id).all()
    completed = all(item.user_answer is not None for item in all_rounds)
    reward_granted = 0
    progress_info = None

    if completed:
        run.status = "completed"
        run.completed_at = func.current_timestamp()
        run.cleared = run.correct_count >= stage.pass_correct

        stars = 0
        if run.cleared:
            stars = 1
            if run.score > run.ai_score:
                stars += 1
            if run.correct_count >= stage.question_count:
                stars += 1
        run.stars = stars

        progress = db.query(AIStageProgress).filter(
            AIStageProgress.user_id == user.id,
            AIStageProgress.stage_id == stage.id,
        ).first()
        first_clear = False
        if not progress:
            progress = AIStageProgress(user_id=user.id, stage_id=stage.id)
            db.add(progress)
            first_clear = bool(run.cleared)
        elif not progress.cleared and run.cleared:
            first_clear = True

        progress.attempts = (progress.attempts or 0) + 1
        progress.cleared = bool(progress.cleared or run.cleared)
        progress.stars = max(progress.stars or 0, run.stars)
        progress.best_score = max(progress.best_score or 0, run.score)
        progress.best_correct = max(progress.best_correct or 0, run.correct_count)
        progress.best_ai_score = max(progress.best_ai_score or 0, run.ai_score)
        progress.updated_at = func.current_timestamp()

        if first_clear:
            reward_granted = stage.reward_points
            run.reward_granted = reward_granted
            user.total_score = (user.total_score or 0) + reward_granted

        user.total_games = (user.total_games or 0) + 1
        if run.cleared:
            user.win_count = (user.win_count or 0) + 1
            user.streak = (user.streak or 0) + 1
        else:
            user.streak = 0

        result_key = "win" if run.cleared else "lose"
        run.ai_comment = generate_comment(
            stage.boss_name,
            result_key,
            run.score,
            run.ai_score,
            run.correct_count,
            stage.question_count,
        )
        progress_info = {
            "cleared": run.cleared,
            "stars": run.stars,
            "first_clear": first_clear,
            "reward_granted": reward_granted,
            "pass_correct": stage.pass_correct,
            "question_count": stage.question_count,
        }

    db.commit()

    return {
        "success": True,
        "data": {
            "run_id": run.id,
            "round_number": round_item.round_number,
            "correct_meaning": round_item.word.meaning,
            "example": round_item.word.example,
            "user": {
                "answer": selected or None,
                "correct": user_correct,
                "score": user_score,
                "time_left": time_left,
                "timed_out": not bool(selected),
            },
            "ai": {
                "answer": ai_turn["answer"],
                "correct": ai_turn["correct"],
                "score": ai_turn["score"],
                "time_left": ai_turn["time_left"],
                "latency_ms": ai_turn["latency_ms"],
                "source": ai_turn["source"],
            },
            "score": run.score,
            "correct_count": run.correct_count,
            "ai_score": run.ai_score,
            "ai_correct_count": run.ai_correct_count,
            "status": run.status,
            "is_completed": completed,
            "cleared": bool(run.cleared),
            "stars": run.stars or 0,
            "winner": "user" if (run.cleared and run.score > run.ai_score) else ("ai" if run.ai_score > run.score else "draw"),
            "ai_comment": run.ai_comment,
            "progress": progress_info,
        },
    }


@router.get("/challenge/runs/{run_id}")
def get_ai_stage_run(run_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    run = db.query(AIStageRun).filter(AIStageRun.id == run_id, AIStageRun.user_id == user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="闯关记录不存在")
    return {"success": True, "data": serialize_run(run)}


@router.get("/challenge/runs/latest/current")
def latest_active_run(user=Depends(get_current_user), db: Session = Depends(get_db)):
    run = db.query(AIStageRun).filter(
        AIStageRun.user_id == user.id,
        AIStageRun.status == "in_progress",
    ).order_by(AIStageRun.id.desc()).first()
    return {"success": True, "data": serialize_run(run) if run else None}