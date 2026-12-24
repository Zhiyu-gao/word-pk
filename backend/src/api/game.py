from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from ..schemas.game import GameStartRequest, GameAnswerRequest, GameRecordResponse, RankingResponse
from ..services.game_service import start_game, submit_answer, get_game_records, get_ranking
from ..database import get_db
from .auth import get_current_user

router = APIRouter()

@router.post("/start")
def game_start(
    request: GameStartRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 旧实现把 user_id 写死为 1，任何登录用户玩单人模式都会记到 1 号账号头上
    result = start_game(db, user_id=user.id, request=request)
    if "error" in result:
        return {"success": False, "message": result["error"]}
    return {"success": True, "data": result}

@router.post("/answer")
def game_answer(
    request: GameAnswerRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    result = submit_answer(db, request, user_id=user.id)
    if "error" in result:
        return {"success": False, "message": result["error"]}
    return {"success": True, "data": result}

@router.get("/records")
def game_records(
    limit: int = Query(10, ge=1, le=50),
    user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 只能看自己的战绩，避免传别人的 user_id 越权查询
    records = get_game_records(db, user_id=user.id, limit=limit)
    return {
        "success": True,
        "data": [
            {
                "id": r.id,
                "score": r.score,
                "correct_count": r.correct_count,
                "total_count": r.total_count,
                "duration": r.duration,
                "is_win": r.is_win,
                "created_at": r.created_at.isoformat()
            }
            for r in records
        ]
    }

@router.get("/ranking")
def game_ranking(
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db)
):
    ranking = get_ranking(db, limit=limit)
    return {"success": True, "data": ranking}