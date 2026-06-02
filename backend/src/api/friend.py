from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models.user import User
from ..models.friend_relation import FriendRelation, FriendStatus
from ..schemas.auth import UserResponse
from .auth import get_current_user

router = APIRouter()

@router.post("/add")
def add_friend(
    friend_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if user.id == friend_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="不能添加自己为好友"
        )
    
    friend = db.query(User).filter(User.id == friend_id).first()
    if not friend:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    
    existing_relation = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user.id) & (FriendRelation.friend_id == friend_id)) |
        ((FriendRelation.user_id == friend_id) & (FriendRelation.friend_id == user.id))
    ).first()
    
    if existing_relation:
        if existing_relation.status == FriendStatus.PENDING:
            if existing_relation.user_id == user.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="好友请求已发送"
                )
            else:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="对方已向你发送好友请求，请先处理"
                )
        elif existing_relation.status == FriendStatus.ACCEPTED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="你们已经是好友"
            )
    
    new_relation = FriendRelation(
        user_id=user.id,
        friend_id=friend_id,
        status=FriendStatus.PENDING
    )
    db.add(new_relation)
    db.commit()
    
    return {
        "success": True,
        "message": "好友请求已发送"
    }

@router.post("/accept/{request_id}")
def accept_friend(
    request_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    relation = db.query(FriendRelation).filter(
        FriendRelation.id == request_id,
        FriendRelation.friend_id == user.id,
        FriendRelation.status == FriendStatus.PENDING
    ).first()
    
    if not relation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="好友请求不存在"
        )
    
    relation.status = FriendStatus.ACCEPTED
    db.commit()
    
    return {
        "success": True,
        "message": "已成功添加好友"
    }

@router.post("/reject/{request_id}")
def reject_friend(
    request_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    relation = db.query(FriendRelation).filter(
        FriendRelation.id == request_id,
        FriendRelation.friend_id == user.id,
        FriendRelation.status == FriendStatus.PENDING
    ).first()
    
    if not relation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="好友请求不存在"
        )
    
    db.delete(relation)
    db.commit()
    
    return {
        "success": True,
        "message": "已拒绝好友请求"
    }

@router.delete("/{friend_id}")
def remove_friend(
    friend_id: int,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    relation = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user.id) & (FriendRelation.friend_id == friend_id)) |
        ((FriendRelation.user_id == friend_id) & (FriendRelation.friend_id == user.id))
    ).first()
    
    if not relation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="好友关系不存在"
        )
    
    db.delete(relation)
    db.commit()
    
    return {
        "success": True,
        "message": "已删除好友"
    }

@router.get("/list")
def get_friends(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    relations = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user.id) | (FriendRelation.friend_id == user.id)),
        FriendRelation.status == FriendStatus.ACCEPTED
    ).all()
    
    friends = []
    for relation in relations:
        if relation.user_id == user.id:
            friend = relation.friend
        else:
            friend = relation.user
        friends.append({
            "id": friend.id,
            "nickname": friend.nickname,
            "email": friend.email,
            "avatar": friend.avatar,
            "total_score": friend.total_score,
            "win_count": friend.win_count,
            "total_games": friend.total_games,
            "created_at": friend.created_at
        })
    
    return {
        "success": True,
        "data": friends
    }

@router.get("/requests")
def get_friend_requests(
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    requests = db.query(FriendRelation).filter(
        FriendRelation.friend_id == user.id,
        FriendRelation.status == FriendStatus.PENDING
    ).all()
    
    pending_requests = []
    for req in requests:
        pending_requests.append({
            "id": req.id,
            "user_id": req.user_id,
            "nickname": req.user.nickname,
            "email": req.user.email,
            "avatar": req.user.avatar,
            "created_at": req.created_at
        })
    
    return {
        "success": True,
        "data": pending_requests
    }

@router.get("/search")
def search_users(
    keyword: str,
    user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    users = db.query(User).filter(
        User.id != user.id,
        (User.nickname.like(f"%{keyword}%")) | (User.email.like(f"%{keyword}%"))
    ).limit(20).all()
    
    results = []
    for u in users:
        relation = db.query(FriendRelation).filter(
            ((FriendRelation.user_id == user.id) & (FriendRelation.friend_id == u.id)) |
            ((FriendRelation.user_id == u.id) & (FriendRelation.friend_id == user.id))
        ).first()
        
        status = "none"
        if relation:
            if relation.status == FriendStatus.PENDING:
                status = "pending" if relation.user_id == user.id else "received"
            elif relation.status == FriendStatus.ACCEPTED:
                status = "friend"
        
        results.append({
            "id": u.id,
            "nickname": u.nickname,
            "email": u.email,
            "avatar": u.avatar,
            "status": status
        })
    
    return {
        "success": True,
        "data": results
    }