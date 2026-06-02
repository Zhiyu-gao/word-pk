from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from ..schemas.game import GameStartRequest, GameAnswerRequest, GameRecordResponse, RankingResponse
from ..services.game_service import start_game, submit_answer, get_game_records, get_ranking
from ..database import get_db

router = APIRouter()

@router.post("/start")
def game_start(request: GameStartRequest, db: Session = Depends(get_db)):
    result = start_game(db, user_id=1, request=request)
    if "error" in result:
        return {"success": False, "message": result["error"]}
    return {"success": True, "data": result}

@router.post("/answer")
def game_answer(request: GameAnswerRequest, db: Session = Depends(get_db)):
    result = submit_answer(db, request)
    if "error" in result:
        return {"success": False, "message": result["error"]}
    return {"success": True, "data": result}

@router.get("/records")
def game_records(
    user_id: int = Query(1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db)
):
    records = get_game_records(db, user_id=user_id, limit=limit)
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