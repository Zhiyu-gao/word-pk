"""Authoritative duel timing, answering and exactly-once settlement."""
from __future__ import annotations

import math
from datetime import datetime, timezone

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from ..models.duel import Duel, DuelRound, DuelStatus
from ..models.user import User
from . import matchmaking_service as matchmaking
from .mistake_service import record_answer


class DuelServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def remaining_seconds(started_at: datetime, time_limit: int, now: datetime) -> int:
    """Calculate the authoritative remaining time; client countdown is display-only."""
    elapsed = max(0.0, (_utc(now) - _utc(started_at)).total_seconds())
    return max(0, min(time_limit, math.ceil(time_limit - elapsed)))


def settle_duel_once(db: Session, duel: Duel, now: datetime) -> bool:
    """Settle wins, games and Elo once, even under duplicate/concurrent requests."""
    claimed = db.query(Duel).filter(
        Duel.id == duel.id,
        Duel.status == DuelStatus.COMPLETED,
        Duel.settled_at.is_(None),
    ).update({Duel.settled_at: now}, synchronize_session=False)
    if claimed != 1:
        return False

    if duel.winner_id:
        winner_score = duel.challenger_score if duel.winner_id == duel.challenger_id else duel.challenged_score
        db.query(User).filter(User.id == duel.winner_id).update({
            User.win_count: func.coalesce(User.win_count, 0) + 1,
            User.total_score: func.coalesce(User.total_score, 0) + (winner_score or 0),
        }, synchronize_session=False)
    db.query(User).filter(User.id.in_([duel.challenger_id, duel.challenged_id])).update({
        User.total_games: func.coalesce(User.total_games, 0) + 1,
    }, synchronize_session=False)
    matchmaking.apply_duel_elo(db, duel)
    return True


def submit_answer(
    db: Session,
    *,
    duel_id: int,
    round_number: int,
    selected_answer: str | None,
    user_id: int,
) -> dict:
    try:
        duel = db.query(Duel).filter(
            Duel.id == duel_id,
            ((Duel.challenger_id == user_id) | (Duel.challenged_id == user_id)),
            Duel.status == DuelStatus.IN_PROGRESS,
        ).first()
        if not duel:
            raise DuelServiceError(404, "对战不存在或状态不正确")

        duel_round = db.query(DuelRound).filter(
            DuelRound.duel_id == duel_id,
            DuelRound.round_number == round_number,
        ).first()
        if not duel_round:
            raise DuelServiceError(404, "回合不存在")

        is_challenger = duel.challenger_id == user_id
        prefix = "challenger" if is_challenger else "challenged"
        started_at = getattr(duel_round, f"{prefix}_started_at")
        if started_at is None:
            raise DuelServiceError(409, "该回合尚未开始，请按顺序作答")

        now = datetime.now(timezone.utc)
        time_left = remaining_seconds(started_at, duel_round.time_limit or 13, now)
        selected_meaning = (selected_answer or "").strip()
        is_correct = time_left > 0 and selected_meaning == duel_round.word.meaning
        points = 10 + time_left if is_correct else 0

        answer_column = getattr(DuelRound, f"{prefix}_answer")
        updated = db.query(DuelRound).filter(
            DuelRound.id == duel_round.id,
            answer_column.is_(None),
        ).update({
            answer_column: 1 if is_correct else 0,
            getattr(DuelRound, f"{prefix}_correct"): 1 if is_correct else 0,
            getattr(DuelRound, f"{prefix}_answered_at"): now,
        }, synchronize_session=False)
        if updated != 1:
            raise DuelServiceError(409, "该回合已作答，请勿重复提交")

        # The next round starts only after this player answers the current one.
        next_round = db.query(DuelRound).filter(
            DuelRound.duel_id == duel_id,
            DuelRound.round_number == round_number + 1,
        ).first()
        if next_round and getattr(next_round, f"{prefix}_started_at") is None:
            setattr(next_round, f"{prefix}_started_at", now)

        score_column = getattr(Duel, f"{prefix}_score")
        db.query(Duel).filter(Duel.id == duel.id).update({
            score_column: func.coalesce(score_column, 0) + points,
        }, synchronize_session=False)
        db.flush()
        db.refresh(duel)

        record_answer(db, user_id, duel_round.word, is_correct, selected_meaning or None, source="duel")
        # Completion is decided by the database in the same UPDATE that claims it.
        # Even if two final answers raced, only one statement can change IN_PROGRESS.
        unanswered_round = db.query(DuelRound.id).filter(
            DuelRound.duel_id == duel.id,
            (DuelRound.challenger_answer.is_(None)) | (DuelRound.challenged_answer.is_(None)),
        ).exists()
        winner_id = case(
            (Duel.challenger_score > Duel.challenged_score, Duel.challenger_id),
            (Duel.challenged_score > Duel.challenger_score, Duel.challenged_id),
            else_=None,
        )
        completed = db.query(Duel).filter(
            Duel.id == duel.id,
            Duel.status == DuelStatus.IN_PROGRESS,
            ~unanswered_round,
        ).update({
            Duel.status: DuelStatus.COMPLETED,
            Duel.completed_at: now,
            Duel.winner_id: winner_id,
        }, synchronize_session=False)
        db.refresh(duel)
        if completed == 1:
            settle_duel_once(db, duel, now)

        db.commit()
        return {
            "duel_id": duel.id,
            "challenger_id": duel.challenger_id,
            "challenged_id": duel.challenged_id,
            "winner_id": duel.winner_id,
            "round_number": round_number,
            "is_correct": is_correct,
            "correct_meaning": duel_round.word.meaning,
            "score": points,
            "time_left": time_left,
            "time_bonus": time_left if is_correct else 0,
            "challenger_score": duel.challenger_score,
            "challenged_score": duel.challenged_score,
            "status": duel.status.value,
            "is_completed": duel.status == DuelStatus.COMPLETED,
        }
    except Exception:
        db.rollback()
        raise
