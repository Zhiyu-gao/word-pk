"""天梯与匹配算法接口：/api/match/*"""
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.player_rating import PlayerRating
from ..models.user import User
from ..models.vocab_book import VocabBook
from ..services import matchmaking_service as mm
from .auth import get_current_user

router = APIRouter()


class MatchQueueRequest(BaseModel):
    source_mode: str = Field("official", pattern="^(official|custom|mixed|mistakes)$")
    official_levels: list[int] = Field(default_factory=lambda: [1])
    book_ids: list[int] = Field(default_factory=list)


@router.get("/profile")
def match_profile(user=Depends(get_current_user), db: Session = Depends(get_db)):
    """我的天梯分、段位、胜率。"""
    return {"success": True, "data": mm.get_profile(db, user.id)}


@router.get("/leaderboard")
def match_leaderboard(limit: int = 20, db: Session = Depends(get_db)):
    """天梯排行榜（按 rating 倒序；只列打过至少 1 场或分数有变化的人）。"""
    limit = max(1, min(limit, 100))
    rows = (
        db.query(PlayerRating, User)
        .join(User, User.id == PlayerRating.user_id)
        .filter(PlayerRating.games > 0)
        .order_by(PlayerRating.rating.desc(), PlayerRating.games.desc())
        .limit(limit)
        .all()
    )
    data = []
    for index, (rating_row, user_row) in enumerate(rows, 1):
        info = mm.serialize_rating(rating_row)
        data.append({
            "rank": index,
            "user_id": user_row.id,
            "nickname": user_row.nickname,
            "rating": info["rating"],
            "tier": info["tier"],
            "games": info["games"],
            "wins": info["wins"],
            "win_rate": info["win_rate"],
        })
    return {"success": True, "data": data}


@router.post("/queue")
def match_queue(
    request: MatchQueueRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """进入匹配队列：如果能立刻匹配到人，返回 matched=true 和 duel_id；否则返回 searching。"""
    if request.source_mode == "custom":
        owned = (
            db.query(VocabBook.id)
            .filter(VocabBook.user_id == user.id, VocabBook.id.in_(request.book_ids or []))
            .count()
        )
        if not owned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="请先选择自己创建的词汇本",
            )
    result = mm.enqueue(db, user, request.source_mode, request.official_levels, request.book_ids)
    return {"success": True, "data": result}


@router.get("/status")
def match_status(user=Depends(get_current_user), db: Session = Depends(get_db)):
    """查询匹配状态：searching（含等待秒数/当前分差窗口/是否可转 AI 兜底）或 matched。"""
    return {"success": True, "data": mm.get_status(db, user.id)}


@router.post("/cancel")
def match_cancel(user=Depends(get_current_user)):
    """退出匹配队列 / 清除已匹配结果。"""
    return {"success": True, "data": mm.cancel(user.id)}