from sqlalchemy import BigInteger, Column, Integer, String, Boolean, TIMESTAMP, Enum
from sqlalchemy.sql import func
from ..database import Base
import enum

class RoleEnum(enum.Enum):
    ADMIN = "admin"
    USER = "user"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    nickname = Column(String(50), unique=True, nullable=False)
    email = Column(String(100), unique=True, nullable=True)
    password = Column(String(255), nullable=False)
    avatar = Column(String(255))
    role = Column(Enum(RoleEnum), default=RoleEnum.USER)
    total_score = Column(BigInteger, default=0)
    win_count = Column(Integer, default=0)
    total_games = Column(Integer, default=0)
    streak = Column(Integer, default=0)
    last_login_at = Column(TIMESTAMP)
    last_login_ip = Column(String(50))
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
