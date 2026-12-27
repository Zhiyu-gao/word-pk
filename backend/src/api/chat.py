from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.chat_message import ChatMessage
from ..models.friend_relation import FriendRelation, FriendStatus
from ..models.user import User
from .auth import get_current_user

router = APIRouter()

@router.post("/send")
def send_message(
    receiver_id: int,
    content: str,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if user.id == receiver_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="不能给自己发送消息"
        )
    
    receiver = db.query(User).filter(User.id == receiver_id).first()
    if not receiver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="接收者不存在"
        )
    
    is_friend = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user.id) & (FriendRelation.friend_id == receiver_id)) |
        ((FriendRelation.user_id == receiver_id) & (FriendRelation.friend_id == user.id)),
        FriendRelation.status == FriendStatus.ACCEPTED
    ).first()
    
    if not is_friend:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="只能给好友发送消息"
        )
    
    message = ChatMessage(
        sender_id=user.id,
        receiver_id=receiver_id,
        content=content
    )
    db.add(message)
    db.commit()
    db.refresh(message)
    
    return {
        "success": True,
        "data": {
            "id": message.id,
            "sender_id": message.sender_id,
            "sender_nickname": user.nickname,
            "receiver_id": message.receiver_id,
            "content": message.content,
            "timestamp": message.timestamp,
            "is_read": message.is_read
        }
    }

@router.get("/history")
def get_chat_history(
    friend_id: int,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if user.id == friend_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="不能查看自己的消息"
        )
    
    messages = db.query(ChatMessage).filter(
        or_(
            (ChatMessage.sender_id == user.id) & (ChatMessage.receiver_id == friend_id),
            (ChatMessage.sender_id == friend_id) & (ChatMessage.receiver_id == user.id)
        )
    ).order_by(ChatMessage.timestamp.desc()).offset((page - 1) * limit).limit(limit).all()
    
    messages.reverse()
    
    db.query(ChatMessage).filter(
        ChatMessage.sender_id == friend_id,
        ChatMessage.receiver_id == user.id,
        ChatMessage.is_read == 0
    ).update({"is_read": 1})
    db.commit()
    
    return {
        "success": True,
        "data": [
            {
                "id": msg.id,
                "sender_id": msg.sender_id,
                "sender_nickname": msg.sender.nickname,
                "receiver_id": msg.receiver_id,
                "content": msg.content,
                "timestamp": msg.timestamp,
                "is_read": msg.is_read,
                "is_me": msg.sender_id == user.id
            } for msg in messages
        ]
    }

@router.get("/unread")
def get_unread_count(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    unread_counts = db.query(
        ChatMessage.sender_id,
        User.nickname,
        User.avatar,
        ChatMessage.content,
        ChatMessage.timestamp,
        User.id
    ).join(User, ChatMessage.sender_id == User.id).filter(
        ChatMessage.receiver_id == user.id,
        ChatMessage.is_read == 0
    ).group_by(ChatMessage.sender_id).all()
    
    result = []
    for sender_id, nickname, avatar, content, timestamp, id in unread_counts:
        count = db.query(ChatMessage).filter(
            ChatMessage.sender_id == sender_id,
            ChatMessage.receiver_id == user.id,
            ChatMessage.is_read == 0
        ).count()
        
        result.append({
            "user_id": sender_id,
            "nickname": nickname,
            "avatar": avatar,
            "unread_count": count,
            "last_message": content,
            "last_time": timestamp
        })
    
    return {
        "success": True,
        "data": result
    }

@router.get("/conversations")
def get_conversations(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    subquery = db.query(
        ChatMessage.sender_id,
        ChatMessage.receiver_id,
        ChatMessage.timestamp,
        ChatMessage.content,
        ChatMessage.is_read
    ).filter(
        (ChatMessage.sender_id == user.id) | (ChatMessage.receiver_id == user.id)
    ).order_by(ChatMessage.timestamp.desc()).distinct(
        ChatMessage.sender_id, ChatMessage.receiver_id
    ).subquery()
    
    conversations = db.query(
        subquery.c.sender_id,
        subquery.c.receiver_id,
        subquery.c.timestamp,
        subquery.c.content,
        subquery.c.is_read
    ).order_by(subquery.c.timestamp.desc()).all()
    
    result = []
    for sender_id, receiver_id, timestamp, content, is_read in conversations:
        other_id = receiver_id if sender_id == user.id else sender_id
        other_user = db.query(User).filter(User.id == other_id).first()
        
        unread_count = db.query(ChatMessage).filter(
            ChatMessage.sender_id == other_id,
            ChatMessage.receiver_id == user.id,
            ChatMessage.is_read == 0
        ).count()
        
        result.append({
            "user_id": other_id,
            "nickname": other_user.nickname,
            "avatar": other_user.avatar,
            "last_message": content,
            "last_time": timestamp,
            "unread_count": unread_count
        })
    
    return {
        "success": True,
        "data": result
    }