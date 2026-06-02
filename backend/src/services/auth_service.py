from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from ..models.user import User
from ..models.login_log import LoginLog
from ..schemas.auth import UserCreate, UserLogin
from ..utils.jwt import verify_password, get_password_hash, create_access_token
from datetime import timedelta
from sqlalchemy.sql import func

def register_user(db: Session, user_data: UserCreate):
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
        nickname=user_data.nickname
    )
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    access_token = create_access_token(
        data={"sub": str(new_user.id)},
        expires_delta=timedelta(minutes=30)
    )
    
    return {"user": new_user, "access_token": access_token}

def login_user(db: Session, login_data: UserLogin, ip_address: str = None, user_agent: str = None):
    user = db.query(User).filter(User.email == login_data.email).first()
    if not user or not verify_password(login_data.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="邮箱或密码错误"
        )
    
    user.last_login_at = func.current_timestamp()
    user.last_login_ip = ip_address
    db.commit()
    
    login_log = LoginLog(
        user_id=user.id,
        ip_address=ip_address,
        user_agent=user_agent
    )
    db.add(login_log)
    db.commit()
    
    access_token = create_access_token(
        data={"sub": str(user.id)},
        expires_delta=timedelta(minutes=30)
    )
    
    return {"user": user, "access_token": access_token}

def get_user_by_id(db: Session, user_id: int) -> User | None:
    return db.query(User).filter(User.id == user_id).first()