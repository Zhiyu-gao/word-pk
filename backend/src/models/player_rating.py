from sqlalchemy import TIMESTAMP, Column, Float, ForeignKey, Integer
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class PlayerRating(Base):
    """玩家天梯分（Elo）：好友对战、随机匹配对战、AI 对战都会更新同一个分数。

    初始 1200 分；rating 是连续的技能估计，用作匹配算法里的实力坐标。
    """
    __tablename__ = "player_ratings"

    user_id = Column(Integer, ForeignKey("users.id"), primary_key=True)
    rating = Column(Float, nullable=False, default=1200.0)
    games = Column(Integer, nullable=False, default=0)
    wins = Column(Integer, nullable=False, default=0)
    losses = Column(Integer, nullable=False, default=0)
    draws = Column(Integer, nullable=False, default=0)
    highest_rating = Column(Float, nullable=False, default=1200.0)
    updated_at = Column(TIMESTAMP, default=func.current_timestamp(), onupdate=func.current_timestamp())

    user = relationship("User")