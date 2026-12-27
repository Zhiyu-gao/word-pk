from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

from ..models.login_log import LoginLog
from ..models.user import User
from ..schemas.auth import UserCreate, UserLogin
from ..utils.jwt import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    create_access_token,
    get_password_hash,
    verify_password,
)


def normalize_user_agent(user_agent: str | None) -> str | None:
    if not user_agent:
        return None
    return user_agent[:255]


def register_user(db: Session, user_data: UserCreate, ip_address: str = None, user_agent: str = None):
    nickname = user_data.nickname.strip()
    if db.query(User).filter(User.nickname == nickname).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="昵称已被注册"
        )

    if user_data.email:
        existing_user = db.query(User).filter(User.email == user_data.email).first()
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="邮箱已被注册"
            )
    
    hashed_password = get_password_hash(user_data.password)
    new_user = User(
        email=user_data.email,
        password=hashed_password,
        nickname=nickname
    )
    
    new_user.last_login_at = func.current_timestamp()
    new_user.last_login_ip = ip_address
    try:
        db.add(new_user)
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="昵称或邮箱已被注册"
        )

    login_log = LoginLog(
        user_id=new_user.id,
        ip_address=ip_address,
        user_agent=normalize_user_agent(user_agent)
    )
    try:
        db.add(login_log)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="昵称或邮箱已被注册"
        )
    db.refresh(new_user)
    
    access_token = create_access_token(
        data={"sub": str(new_user.id)},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    
    return {"user": new_user, "access_token": access_token}

def login_user(db: Session, login_data: UserLogin, ip_address: str = None, user_agent: str = None):
    account = (login_data.account or login_data.email or "").strip()
    if not account:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="请填写账号或邮箱"
        )

    user = db.query(User).filter(
        or_(User.email == account, User.nickname == account)
    ).first()
    if not user or not verify_password(login_data.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="账号或密码错误"
        )
    
    user.last_login_at = func.current_timestamp()
    user.last_login_ip = ip_address
    db.commit()
    
    login_log = LoginLog(
        user_id=user.id,
        ip_address=ip_address,
        user_agent=normalize_user_agent(user_agent)
    )
    db.add(login_log)
    db.commit()
    
    access_token = create_access_token(
        data={"sub": str(user.id)},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    
    return {"user": user, "access_token": access_token}

def get_user_by_id(db: Session, user_id: int) -> User | None:
    return db.query(User).filter(User.id == user_id).first()
