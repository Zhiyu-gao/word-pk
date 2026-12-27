from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class UserCreate(BaseModel):
    email: EmailStr | None = Field(None, description="用户邮箱")
    password: str = Field(..., min_length=6, description="密码（至少6位）")
    nickname: str = Field(..., min_length=1, max_length=50, description="用户昵称")

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, value):
        if value == "":
            return None
        return value

class UserLogin(BaseModel):
    account: str | None = Field(None, min_length=1, description="账号昵称或邮箱")
    email: str | None = Field(None, min_length=1, description="用户邮箱，兼容旧登录参数")
    password: str = Field(..., description="密码")

class UserResponse(BaseModel):
    id: int
    nickname: str
    email: str | None
    avatar: str | None
    role: str
    total_score: int
    win_count: int
    total_games: int
    streak: int
    last_login_at: datetime | None
    last_login_ip: str | None
    created_at: datetime

    class Config:
        from_attributes = True
