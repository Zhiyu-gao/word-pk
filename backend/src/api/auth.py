from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.user import RoleEnum
from ..schemas.auth import UserCreate, UserLogin, UserResponse
from ..services.auth_service import get_user_by_id, login_user, register_user
from ..utils.jwt import decode_access_token

router = APIRouter()

async def get_current_user(request: Request, db: Session = Depends(get_db)):
    token = request.headers.get("Authorization", "").replace("Bearer ", "")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未提供认证令牌"
        )
    
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="无效的认证令牌"
        )
    
    user_id = int(payload.get("sub"))
    user = get_user_by_id(db, user_id)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    
    return user

async def get_current_admin(user = Depends(get_current_user)):
    if user.role != RoleEnum.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无管理员权限"
        )
    return user

@router.post("/register")
def register(request: UserCreate, db: Session = Depends(get_db), req: Request = None):
    ip_address = req.client.host if req else None
    user_agent = req.headers.get("User-Agent") if req else None
    result = register_user(db, request, ip_address, user_agent)
    return {
        "success": True,
        "data": {
            "user": UserResponse.from_orm(result["user"]),
            "access_token": result["access_token"]
        }
    }

@router.post("/login")
def login(request: UserLogin, db: Session = Depends(get_db), req: Request = None):
    ip_address = req.client.host if req else None
    user_agent = req.headers.get("User-Agent") if req else None
    result = login_user(db, request, ip_address, user_agent)
    return {
        "success": True,
        "data": {
            "user": UserResponse.from_orm(result["user"]),
            "access_token": result["access_token"]
        }
    }

@router.get("/me")
def get_me(user = Depends(get_current_user)):
    return {
        "success": True,
        "data": UserResponse.from_orm(user)
    }
