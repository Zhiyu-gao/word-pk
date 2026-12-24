from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.board_message import BoardMessage
from ..services.ws_manager import ws_manager
from .auth import get_current_admin, get_current_user

router = APIRouter()


class BoardMessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=500)

    @field_validator("content")
    @classmethod
    def normalize_content(cls, value: str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("留言内容不能为空")
        return cleaned


def serialize_message(message: BoardMessage):
    return {
        "id": message.id,
        "user_id": message.user_id,
        "nickname": message.user.nickname if message.user else "已注销用户",
        "avatar": message.user.avatar if message.user else None,
        "role": message.user.role.value if message.user and hasattr(message.user.role, "value") else str(message.user.role) if message.user else "user",
        "content": message.content,
        "created_at": message.created_at,
    }


@router.get("/messages")
def list_messages(
    page: int = Query(1, ge=1),
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(BoardMessage).filter(BoardMessage.is_deleted.is_(False))
    total = query.count()
    messages = (
        query
        .order_by(BoardMessage.created_at.desc(), BoardMessage.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "success": True,
        "data": {
            "messages": [serialize_message(message) for message in messages],
            "total": total,
            "page": page,
            "limit": limit,
        },
    }


@router.post("/messages")
def create_message(
    payload: BoardMessageCreate,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message = BoardMessage(
        user_id=user.id,
        content=payload.content,
    )
    db.add(message)
    db.commit()
    db.refresh(message)

    data = serialize_message(message)
    online_ids = list(ws_manager.online_user_ids())
    if online_ids:
        ws_manager.emit_to_users(online_ids, {
            "type": "board_message_created",
            "data": data,
        })

    return {
        "success": True,
        "message": "留言已发布",
        "data": data,
    }


@router.delete("/messages/{message_id}")
def delete_message(
    message_id: int,
    _admin=Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    message = db.query(BoardMessage).filter(BoardMessage.id == message_id).first()
    if not message or message.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="留言不存在",
        )

    message.is_deleted = True
    db.commit()

    online_ids = list(ws_manager.online_user_ids())
    if online_ids:
        ws_manager.emit_to_users(online_ids, {
            "type": "board_message_deleted",
            "data": {"id": message_id},
        })

    return {
        "success": True,
        "message": "留言已删除",
        "data": {"id": message_id},
    }
