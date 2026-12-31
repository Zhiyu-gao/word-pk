from sqlalchemy import TIMESTAMP, Column, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class VocabTestSession(Base):
    """一次自适应词汇量测试：题目进度与结果都以 JSON 保存在 state/result 中。"""
    __tablename__ = "vocab_test_sessions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    length = Column(Integer, nullable=False, default=15)
    status = Column(String(20), nullable=False, default="active")  # active / completed
    state = Column(Text, nullable=False, default="{}")
    result = Column(Text)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    completed_at = Column(TIMESTAMP)

    user = relationship("User")
