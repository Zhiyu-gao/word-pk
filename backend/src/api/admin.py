from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.login_log import LoginLog
from ..models.user import RoleEnum, User
from ..schemas.auth import UserResponse
from ..services.ws_manager import ws_manager
from .auth import get_current_admin

router = APIRouter()


def serialize_user_with_online(user: User):
    data = UserResponse.model_validate(user).model_dump()
    data["is_online"] = ws_manager.is_user_online(user.id)
    return data


@router.get("/users")
def get_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    role: str = None,
    admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    query = db.query(User)
    
    if role:
        if role == "admin":
            query = query.filter(User.role == RoleEnum.ADMIN)
        elif role == "user":
            query = query.filter(User.role == RoleEnum.USER)
    
    total = query.count()
    users = query.offset((page - 1) * limit).limit(limit).all()
    online_user_ids = ws_manager.online_user_ids()
    all_total = db.query(User).count()
    admin_total = db.query(User).filter(User.role == RoleEnum.ADMIN).count()
    user_total = db.query(User).filter(User.role == RoleEnum.USER).count()
    online_total = db.query(User).filter(User.id.in_(online_user_ids)).count() if online_user_ids else 0
    
    return {
        "success": True,
        "data": {
            "users": [serialize_user_with_online(user) for user in users],
            "total": total,
            "all_total": all_total,
            "online_total": online_total,
            "admin_total": admin_total,
            "user_total": user_total,
            "page": page,
            "limit": limit
        }
    }

@router.get("/users/{user_id}")
def get_user_detail(
    user_id: int,
    admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    
    login_logs = db.query(LoginLog).filter(LoginLog.user_id == user_id).order_by(LoginLog.login_time.desc()).all()
    
    return {
        "success": True,
        "data": {
            "user": serialize_user_with_online(user),
            "login_count": len(login_logs),
            "recent_logins": [
                {
                    "id": log.id,
                    "login_time": log.login_time,
                    "ip_address": log.ip_address,
                    "user_agent": log.user_agent
                } for log in login_logs[:10]
            ]
        }
    }

@router.get("/login-logs")
def get_login_logs(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    user_id: int = None,
    admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    query = db.query(LoginLog)
    
    if user_id:
        query = query.filter(LoginLog.user_id == user_id)
    
    query = query.order_by(LoginLog.login_time.desc())
    total = query.count()
    logs = query.offset((page - 1) * limit).limit(limit).all()
    
    return {
        "success": True,
        "data": {
            "logs": [
                {
                    "id": log.id,
                    "user_id": log.user_id,
                    "user_nickname": log.user.nickname if log.user else None,
                    "login_time": log.login_time,
                    "ip_address": log.ip_address,
                    "user_agent": log.user_agent
                } for log in logs
            ],
            "total": total,
            "page": page,
            "limit": limit
        }
    }

@router.put("/users/{user_id}/role")
def update_user_role(
    user_id: int,
    role: str,
    admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    
    if role not in ["admin", "user"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="角色必须是 admin 或 user"
        )
    
    user.role = RoleEnum(role)
    db.commit()
    
    return {
        "success": True,
        "data": UserResponse.from_orm(user)
    }
