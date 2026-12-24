from fastapi import APIRouter, Body, Depends, HTTPException, status, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
import random
from datetime import datetime, timedelta, timezone
from ..database import get_db
from ..models.user import User
from ..models.word import Word
from ..models.duel import Duel, DuelRound, DuelStatus
from ..models.friend_relation import FriendRelation, FriendStatus
from ..models.vocab_book import VocabBook
from ..services.word_service import get_random_distractors, get_random_words_by_source
from ..services.ws_manager import ws_manager
from ..services.mistake_service import record_answer as record_mistake_answer
from ..services import matchmaking_service as mm
from .auth import get_current_user

router = APIRouter()
DUEL_TIME_LIMIT = 13
CHALLENGE_PENDING_TIMEOUT_SECONDS = 90

class DuelAnswerRequest(BaseModel):
    round_number: int = Field(..., ge=1)
    answer: str | None = Field(None, description="选中的中文释义，空值表示超时")
    time_left: int = Field(0, ge=0, le=DUEL_TIME_LIMIT, description="提交时剩余秒数")


class DuelChallengeRequest(BaseModel):
    source_mode: str = Field("official", pattern="^(official|custom|mixed|mistakes)$")
    official_levels: list[int] = Field(default_factory=lambda: [1])
    book_ids: list[int] = Field(default_factory=list)


def parse_int_csv(value: str | None, default: list[int] | None = None) -> list[int]:
    if not value:
        return default or []
    result = []
    for item in value.split(","):
        item = item.strip()
        if item.isdigit():
            result.append(int(item))
    return result or (default or [])


def normalize_challenge_request(request: DuelChallengeRequest) -> DuelChallengeRequest:
    levels = sorted({level for level in request.official_levels if 1 <= level <= 5})
    book_ids = sorted({book_id for book_id in request.book_ids if book_id > 0})
    if request.source_mode in ["official", "mixed"] and not levels:
        levels = [1]
    if request.source_mode == "official":
        book_ids = []
    if request.source_mode == "custom":
        levels = []
    if request.source_mode == "mistakes":
        levels = []
        book_ids = []
    return DuelChallengeRequest(
        source_mode=request.source_mode,
        official_levels=levels,
        book_ids=book_ids,
    )


def get_duel_settings(db: Session, duel: Duel) -> dict:
    levels = parse_int_csv(duel.official_levels, default=[1] if (duel.source_mode or "official") in ["official", "mixed"] else [])
    book_ids = parse_int_csv(duel.book_ids)
    books = []
    if book_ids:
        books = db.query(VocabBook).filter(VocabBook.id.in_(book_ids)).all()
    return {
        "source_mode": duel.source_mode or "official",
        "official_levels": levels,
        "book_ids": book_ids,
        "book_names": [book.name for book in books],
    }


def serialize_duel(db: Session, duel: Duel, existing: bool = False) -> dict:
    return {
        "duel_id": duel.id,
        "challenger_id": duel.challenger_id,
        "challenger_nickname": duel.challenger.nickname,
        "challenged_id": duel.challenged_id,
        "challenged_nickname": duel.challenged.nickname,
        "status": duel.status.value,
        "created_at": duel.created_at,
        "settings": get_duel_settings(db, duel),
        "existing": existing,
    }


def build_duel_options(db: Session, word: Word) -> list[str]:
    """4 个互不相同的释义选项，避免两个干扰项释义重复导致出现两个正确答案。"""
    options = [word.meaning]
    for item in get_random_distractors(db, word, count=12):
        if item.meaning and item.meaning not in options:
            options.append(item.meaning)
        if len(options) >= 4:
            break
    random.shuffle(options)
    return options


def active_duel_is_broken(db: Session, duel: Duel) -> bool:
    if duel.status not in [DuelStatus.ACCEPTED, DuelStatus.IN_PROGRESS]:
        return False
    return db.query(DuelRound.id).filter(DuelRound.duel_id == duel.id).first() is None


def pending_duel_is_expired(duel: Duel) -> bool:
    if duel.status != DuelStatus.PENDING or not duel.created_at:
        return False
    # SQLite 的 CURRENT_TIMESTAMP 存的是 UTC 时间，这里统一按 UTC 比较，
    # 避免在东八区服务器上“刚发起的挑战”被误判为已过期（差 8 小时）。
    created_at = duel.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    else:
        created_at = created_at.astimezone(timezone.utc)
    return datetime.now(timezone.utc) - created_at > timedelta(seconds=CHALLENGE_PENDING_TIMEOUT_SECONDS)


def cancel_duel_as_stale(db: Session, duel: Duel, reason: str = "stale"):
    duel.status = DuelStatus.CANCELLED
    duel.completed_at = func.current_timestamp()
    db.commit()
    ws_manager.emit_to_users([duel.challenger_id, duel.challenged_id], {
        "type": "challenge_cancelled",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "reason": reason,
        }
    })


def create_duel_rounds(db: Session, duel: Duel) -> list[DuelRound]:
    levels = parse_int_csv(duel.official_levels, default=[1] if (duel.source_mode or "official") in ["official", "mixed"] else [])
    words = get_random_words_by_source(
        db,
        user_id=duel.challenger_id,
        count=10,
        levels=levels,
        source_mode=duel.source_mode or "official",
        book_ids=parse_int_csv(duel.book_ids),
    )

    for i, word in enumerate(words, 1):
        db.add(DuelRound(
            duel_id=duel.id,
            word_id=word.id,
            round_number=i,
            time_limit=DUEL_TIME_LIMIT,
        ))

    db.commit()
    return db.query(DuelRound).filter(DuelRound.duel_id == duel.id).order_by(DuelRound.round_number).all()

@router.post("/challenge/{friend_id}")
def challenge_friend(
    friend_id: int,
    request: DuelChallengeRequest = Body(default_factory=DuelChallengeRequest),
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if user.id == friend_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="不能挑战自己"
        )
    
    friend = db.query(User).filter(User.id == friend_id).first()
    if not friend:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    
    is_friend = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user.id) & (FriendRelation.friend_id == friend_id)) |
        ((FriendRelation.user_id == friend_id) & (FriendRelation.friend_id == user.id)),
        FriendRelation.status == FriendStatus.ACCEPTED
    ).first()
    
    if not is_friend:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="只能挑战好友"
        )
    
    existing_duel = db.query(Duel).filter(
        ((Duel.challenger_id == user.id) & (Duel.challenged_id == friend_id)) |
        ((Duel.challenger_id == friend_id) & (Duel.challenged_id == user.id)),
        Duel.status.in_([DuelStatus.PENDING, DuelStatus.ACCEPTED, DuelStatus.IN_PROGRESS])
    ).order_by(Duel.created_at.desc()).first()
    
    if existing_duel:
        if pending_duel_is_expired(existing_duel):
            cancel_duel_as_stale(db, existing_duel, reason="pending_timeout")
        elif active_duel_is_broken(db, existing_duel):
            cancel_duel_as_stale(db, existing_duel, reason="missing_rounds")
        else:
            return {
                "success": True,
                "message": "已有未完成的对战",
                "data": serialize_duel(db, existing_duel, existing=True)
            }

        existing_duel = None

    challenge_settings = normalize_challenge_request(request)

    if challenge_settings.source_mode in ["custom", "mixed"] and challenge_settings.book_ids:
        owned_books = db.query(VocabBook).filter(
            VocabBook.user_id == user.id,
            VocabBook.id.in_(challenge_settings.book_ids),
        ).count()
        if owned_books != len(challenge_settings.book_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="只能使用自己的词汇本发起挑战"
            )
    
    duel = Duel(
        challenger_id=user.id,
        challenged_id=friend_id,
        status=DuelStatus.PENDING,
        source_mode=challenge_settings.source_mode,
        official_levels=",".join(str(level) for level in challenge_settings.official_levels),
        book_ids=",".join(str(book_id) for book_id in challenge_settings.book_ids) or None,
    )
    db.add(duel)
    db.commit()
    db.refresh(duel)
    
    data = serialize_duel(db, duel)
    ws_manager.emit_to_user(friend_id, {
        "type": "challenge_received",
        "data": data,
    })

    return {
        "success": True,
        "message": "挑战已发送",
        "data": data
    }

@router.post("/accept/{duel_id}")
def accept_duel(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        Duel.challenged_id == user.id,
        Duel.status == DuelStatus.PENDING
    ).first()
    
    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="对战请求不存在"
        )
    
    duel.status = DuelStatus.ACCEPTED
    db.commit()
    
    rounds = create_duel_rounds(db, duel)
    if not rounds:
        duel.status = DuelStatus.CANCELLED
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="这个挑战设置里没有可用单词"
        )
    
    ws_manager.emit_to_users([duel.challenger_id, duel.challenged_id], {
        "type": "challenge_accepted",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "settings": get_duel_settings(db, duel),
        }
    })

    return {
        "success": True,
        "message": "已接受挑战",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "settings": get_duel_settings(db, duel),
        }
    }


@router.post("/reject/{duel_id}")
def reject_duel(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        Duel.challenged_id == user.id,
        Duel.status == DuelStatus.PENDING
    ).first()

    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="待处理的对战请求不存在"
        )

    duel.status = DuelStatus.CANCELLED
    db.commit()

    ws_manager.emit_to_user(duel.challenger_id, {
        "type": "challenge_rejected",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
        }
    })

    return {
        "success": True,
        "message": "已拒绝挑战",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value
        }
    }


@router.post("/forfeit/{duel_id}")
def forfeit_duel(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        ((Duel.challenger_id == user.id) | (Duel.challenged_id == user.id)),
        Duel.status.in_([DuelStatus.ACCEPTED, DuelStatus.IN_PROGRESS])
    ).first()

    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="可放弃的对战不存在"
        )

    winner_id = duel.challenged_id if user.id == duel.challenger_id else duel.challenger_id
    duel.status = DuelStatus.COMPLETED
    duel.completed_at = func.current_timestamp()
    duel.winner_id = winner_id

    rounds = db.query(DuelRound).filter(DuelRound.duel_id == duel.id).all()
    for round_item in rounds:
        if user.id == duel.challenger_id and round_item.challenger_answer is None:
            round_item.challenger_answer = 0
            round_item.challenger_correct = 0
        if user.id == duel.challenged_id and round_item.challenged_answer is None:
            round_item.challenged_answer = 0
            round_item.challenged_correct = 0

    winner = db.query(User).filter(User.id == winner_id).first()
    if winner:
        winner.win_count += 1
        winner.total_score += duel.challenger_score if winner_id == duel.challenger_id else duel.challenged_score

    challenger = db.query(User).filter(User.id == duel.challenger_id).first()
    challenged = db.query(User).filter(User.id == duel.challenged_id).first()
    if challenger:
        challenger.total_games += 1
    if challenged:
        challenged.total_games += 1

    # 弃权也按 winner_id 记 Elo（弃权方判负）
    mm.apply_duel_elo(db, duel)
    db.commit()

    ws_manager.emit_to_users([duel.challenger_id, duel.challenged_id], {
        "type": "duel_forfeited",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "winner": duel.winner_id,
            "forfeiter_id": user.id,
        }
    })

    return {
        "success": True,
        "message": "已放弃对战",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "winner": duel.winner_id,
        }
    }


@router.post("/cancel/{duel_id}")
def cancel_duel(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        Duel.challenger_id == user.id,
        Duel.status == DuelStatus.PENDING
    ).first()

    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="待接受的对战不存在"
        )

    duel.status = DuelStatus.CANCELLED
    db.commit()

    ws_manager.emit_to_user(duel.challenged_id, {
        "type": "challenge_cancelled",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
        }
    })

    return {
        "success": True,
        "message": "挑战已取消",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value
        }
    }

@router.post("/start/{duel_id}")
def start_duel(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        ((Duel.challenger_id == user.id) | (Duel.challenged_id == user.id)),
        Duel.status.in_([DuelStatus.ACCEPTED, DuelStatus.IN_PROGRESS])
    ).first()
    
    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="对战不存在或状态不正确"
        )
    
    rounds = db.query(DuelRound).filter(DuelRound.duel_id == duel_id).order_by(DuelRound.round_number).all()
    if not rounds and duel.status == DuelStatus.ACCEPTED:
        rounds = create_duel_rounds(db, duel)

    if not rounds:
        cancel_duel_as_stale(db, duel, reason="missing_rounds")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="这个对战缺少题目，已自动取消，可以重新发起挑战"
        )

    if duel.status == DuelStatus.ACCEPTED:
        duel.status = DuelStatus.IN_PROGRESS
        duel.started_at = func.current_timestamp()
        db.commit()
        ws_manager.emit_to_users([duel.challenger_id, duel.challenged_id], {
            "type": "duel_started",
            "data": {
                "duel_id": duel.id,
                "status": duel.status.value,
            }
        })
    
    return {
        "success": True,
        "message": "对战开始",
        "data": {
            "duel_id": duel.id,
            "status": duel.status.value,
            "challenger": {
                "id": duel.challenger_id,
                "nickname": duel.challenger.nickname
            },
            "challenged": {
                "id": duel.challenged_id,
                "nickname": duel.challenged.nickname
            },
            "settings": get_duel_settings(db, duel),
            "rounds": [
                {
                    "round_number": r.round_number,
                    "word_id": r.word_id,
                    "word": r.word.word,
                    "meaning": r.word.meaning,
                    "options": build_duel_options(db, r.word),
                    "phonetic": r.word.phonetic,
                    "time_limit": DUEL_TIME_LIMIT
                } for r in rounds
            ]
        }
    }

@router.post("/answer/{duel_id}")
def submit_answer(
    duel_id: int,
    request: DuelAnswerRequest,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        ((Duel.challenger_id == user.id) | (Duel.challenged_id == user.id)),
        Duel.status == DuelStatus.IN_PROGRESS
    ).first()
    
    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="对战不存在或状态不正确"
        )
    
    duel_round = db.query(DuelRound).filter(
        DuelRound.duel_id == duel_id,
        DuelRound.round_number == request.round_number
    ).first()
    
    if not duel_round:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="回合不存在"
        )
    
    is_challenger = duel.challenger_id == user.id
    selected_meaning = (request.answer or "").strip()
    is_correct = selected_meaning == duel_round.word.meaning
    points = 10 + request.time_left if is_correct else 0
    
    if is_challenger:
        if duel_round.challenger_answer is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="该回合已作答"
            )
        duel_round.challenger_answer = 1 if is_correct else 0
        duel_round.challenger_correct = 1 if is_correct else 0
        if is_correct:
            duel.challenger_score += points
    else:
        if duel_round.challenged_answer is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="该回合已作答"
            )
        duel_round.challenged_answer = 1 if is_correct else 0
        duel_round.challenged_correct = 1 if is_correct else 0
        if is_correct:
            duel.challenged_score += points

    # 答错/超时记入个人错题本，答对已收录词则累计掌握进度
    record_mistake_answer(db, user.id, duel_round.word, is_correct, selected_meaning or None, source="duel")
    db.commit()
    
    all_rounds = db.query(DuelRound).filter(DuelRound.duel_id == duel_id).all()
    all_answered = all(r.challenger_answer is not None and r.challenged_answer is not None for r in all_rounds)
    
    if all_answered:
        duel.status = DuelStatus.COMPLETED
        duel.completed_at = func.current_timestamp()
        if duel.challenger_score > duel.challenged_score:
            duel.winner_id = duel.challenger_id
        elif duel.challenged_score > duel.challenger_score:
            duel.winner_id = duel.challenged_id
        db.commit()
        
        if duel.winner_id:
            winner = db.query(User).filter(User.id == duel.winner_id).first()
            if winner:
                winner.win_count += 1
                winner.total_score += duel.challenger_score if duel.winner_id == duel.challenger_id else duel.challenged_score
        
        challenger = db.query(User).filter(User.id == duel.challenger_id).first()
        challenged = db.query(User).filter(User.id == duel.challenged_id).first()
        if challenger:
            challenger.total_games += 1
        if challenged:
            challenged.total_games += 1
        # 更新双方 Elo 天梯分（和胜负结算同一个事务提交）
        mm.apply_duel_elo(db, duel)
        db.commit()
    
    ws_manager.emit_to_users([duel.challenger_id, duel.challenged_id], {
        "type": "duel_answered",
        "data": {
            "duel_id": duel.id,
            "round_number": request.round_number,
            "answered_user_id": user.id,
            "status": duel.status.value,
            "is_completed": all_answered,
        }
    })

    return {
        "success": True,
        "data": {
            "duel_id": duel.id,
            "round_number": request.round_number,
            "is_correct": is_correct,
            "score": points,
            "time_bonus": request.time_left if is_correct else 0,
            "challenger_score": duel.challenger_score,
            "challenged_score": duel.challenged_score,
            "status": duel.status.value,
            "is_completed": all_answered
        }
    }

@router.get("/status/{duel_id}")
def get_duel_status(
    duel_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duel = db.query(Duel).filter(
        Duel.id == duel_id,
        ((Duel.challenger_id == user.id) | (Duel.challenged_id == user.id))
    ).first()
    
    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="对战不存在"
        )
    
    rounds = db.query(DuelRound).filter(DuelRound.duel_id == duel_id).order_by(DuelRound.round_number).all()
    if not rounds and duel.status in [DuelStatus.ACCEPTED, DuelStatus.IN_PROGRESS]:
        cancel_duel_as_stale(db, duel, reason="missing_rounds")
        rounds = []
    
    return {
        "success": True,
        "data": {
            "duel_id": duel.id,
            "challenger": {
                "id": duel.challenger_id,
                "nickname": duel.challenger.nickname,
                "score": duel.challenger_score
            },
            "challenged": {
                "id": duel.challenged_id,
                "nickname": duel.challenged.nickname,
                "score": duel.challenged_score
            },
            "status": duel.status.value,
            "winner": duel.winner_id,
            "settings": get_duel_settings(db, duel),
            "rounds": [
                {
                    "round_number": r.round_number,
                    "word": r.word.word,
                    "challenger_answered": r.challenger_answer is not None,
                    "challenged_answered": r.challenged_answer is not None,
                    "challenger_correct": bool(r.challenger_correct),
                    "challenged_correct": bool(r.challenged_correct)
                } for r in rounds
            ],
            "created_at": duel.created_at,
            "started_at": duel.started_at,
            "completed_at": duel.completed_at
        }
    }

@router.get("/history")
def get_duel_history(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    duels = db.query(Duel).filter(
        (Duel.challenger_id == user.id) | (Duel.challenged_id == user.id),
        Duel.status == DuelStatus.COMPLETED
    ).order_by(Duel.completed_at.desc()).all()
    
    return {
        "success": True,
        "data": [
            {
                "duel_id": d.id,
                "opponent_id": d.challenged_id if d.challenger_id == user.id else d.challenger_id,
                "opponent_nickname": d.challenged.nickname if d.challenger_id == user.id else d.challenger.nickname,
                "your_score": d.challenger_score if d.challenger_id == user.id else d.challenged_score,
                "opponent_score": d.challenged_score if d.challenger_id == user.id else d.challenger_score,
                "is_winner": d.winner_id == user.id,
                "completed_at": d.completed_at
            } for d in duels
        ]
    }

@router.get("/pending")
def get_pending_duels(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    pending = db.query(Duel).filter(
        Duel.challenged_id == user.id,
        Duel.status == DuelStatus.PENDING
    ).order_by(Duel.created_at.desc()).all()

    active_pending = []
    for duel in pending:
        if pending_duel_is_expired(duel):
            cancel_duel_as_stale(db, duel, reason="pending_timeout")
        else:
            active_pending.append(duel)
    
    return {
        "success": True,
        "data": [
            {
                "duel_id": d.id,
                "challenger_id": d.challenger_id,
                "challenger_nickname": d.challenger.nickname,
                "created_at": d.created_at,
                "settings": get_duel_settings(db, d),
            } for d in active_pending
        ]
    }
