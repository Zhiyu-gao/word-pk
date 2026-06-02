from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from ..database import get_db
from ..models.user import User
from ..models.word import Word
from ..models.duel import Duel, DuelRound, DuelStatus
from ..models.friend_relation import FriendRelation, FriendStatus
from .auth import get_current_user

router = APIRouter()

@router.post("/challenge/{friend_id}")
def challenge_friend(
    friend_id: int,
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
    ).first()
    
    if existing_duel:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="已有未完成的对战"
        )
    
    duel = Duel(
        challenger_id=user.id,
        challenged_id=friend_id,
        status=DuelStatus.PENDING
    )
    db.add(duel)
    db.commit()
    
    return {
        "success": True,
        "message": "挑战已发送",
        "data": {
            "duel_id": duel.id,
            "challenger_id": duel.challenger_id,
            "challenger_nickname": user.nickname,
            "challenged_id": duel.challenged_id,
            "challenged_nickname": friend.nickname,
            "status": duel.status.value,
            "created_at": duel.created_at
        }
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
    
    words = db.query(Word).order_by(func.random()).limit(10).all()
    
    for i, word in enumerate(words, 1):
        round_data = DuelRound(
            duel_id=duel.id,
            word_id=word.id,
            round_number=i
        )
        db.add(round_data)
    
    db.commit()
    
    return {
        "success": True,
        "message": "已接受挑战",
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
        Duel.status == DuelStatus.ACCEPTED
    ).first()
    
    if not duel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="对战不存在或状态不正确"
        )
    
    duel.status = DuelStatus.IN_PROGRESS
    duel.started_at = func.current_timestamp()
    db.commit()
    
    rounds = db.query(DuelRound).filter(DuelRound.duel_id == duel_id).order_by(DuelRound.round_number).all()
    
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
            "rounds": [
                {
                    "round_number": r.round_number,
                    "word_id": r.word_id,
                    "word": r.word.word,
                    "meaning": r.word.meaning,
                    "phonetic": r.word.phonetic,
                    "time_limit": r.time_limit
                } for r in rounds
            ]
        }
    }

@router.post("/answer/{duel_id}")
def submit_answer(
    duel_id: int,
    round_number: int,
    answer: str,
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
        DuelRound.round_number == round_number
    ).first()
    
    if not duel_round:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="回合不存在"
        )
    
    is_challenger = duel.challenger_id == user.id
    is_correct = answer.strip().lower() == duel_round.word.word.lower()
    
    if is_challenger:
        duel_round.challenger_answer = 1 if is_correct else 0
        duel_round.challenger_correct = 1 if is_correct else 0
        if is_correct:
            duel.challenger_score += 10
    else:
        duel_round.challenged_answer = 1 if is_correct else 0
        duel_round.challenged_correct = 1 if is_correct else 0
        if is_correct:
            duel.challenged_score += 10
    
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
        
        winner = db.query(User).filter(User.id == duel.winner_id).first()
        if winner:
            winner.win_count += 1
            winner.total_score += duel.challenger_score if duel.winner_id == duel.challenger_id else duel.challenged_score
        
        loser_id = duel.challenged_id if duel.winner_id == duel.challenger_id else duel.challenger_id
        loser = db.query(User).filter(User.id == loser_id).first()
        if loser:
            loser.total_games += 1
        
        winner.total_games += 1
        db.commit()
    
    return {
        "success": True,
        "data": {
            "duel_id": duel.id,
            "round_number": round_number,
            "is_correct": is_correct,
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
    
    return {
        "success": True,
        "data": [
            {
                "duel_id": d.id,
                "challenger_id": d.challenger_id,
                "challenger_nickname": d.challenger.nickname,
                "created_at": d.created_at
            } for d in pending
        ]
    }