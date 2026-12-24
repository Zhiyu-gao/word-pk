from sqlalchemy import Column, Integer, String, Text, Boolean, TIMESTAMP, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from ..database import Base


class UserMistake(Base):
    """个人错题本：同一用户同一单词只保留一条，累计错误次数与掌握状态。"""
    __tablename__ = "user_mistakes"
    __table_args__ = (UniqueConstraint("user_id", "word_id", name="uq_user_mistake_user_word"),)

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False, index=True)
    wrong_count = Column(Integer, default=1)
    correct_streak = Column(Integer, default=0)  # 收录后连续答对次数，达到阈值自动移出待巩固
    mastered = Column(Boolean, default=False)
    last_wrong_answer = Column(String(255))  # 最近一次选错的答案（或超时）
    last_source = Column(String(30))  # ai_battle / ai_challenge / duel / practice / manual / import
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    last_wrong_at = Column(TIMESTAMP, default=func.current_timestamp())
    updated_at = Column(TIMESTAMP, default=func.current_timestamp(), onupdate=func.current_timestamp())

    word = relationship("Word")