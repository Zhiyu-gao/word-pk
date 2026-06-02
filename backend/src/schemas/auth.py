from pydantic import BaseModel, EmailStr, Field

class UserCreate(BaseModel):
    email: EmailStr = Field(..., description="用户邮箱")
    password: str = Field(..., min_length=6, description="密码（至少6位）")
    nickname: str = Field(..., min_length=1, max_length=50, description="用户昵称")

class UserLogin(BaseModel):
    email: EmailStr = Field(..., description="用户邮箱")
    password: str = Field(..., description="密码")

class UserResponse(BaseModel):
    id: int
    nickname: str
    email: str
    avatar: str | None
    role: str
    total_score: int
    win_count: int
    total_games: int
    streak: int
    last_login_at: str | None
    last_login_ip: str | None
    created_at: str

    class Config:
        from_attributes = True