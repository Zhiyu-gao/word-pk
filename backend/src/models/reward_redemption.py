from sqlalchemy import Column, ForeignKey, Integer, String, TIMESTAMP
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class RewardRedemption(Base):
    __tablename__ = "reward_redemptions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    prize_id = Column(String(50), nullable=False)
    prize_name = Column(String(100), nullable=False)
    cost_points = Column(String(80), nullable=False)
    status = Column(String(30), default="completed")
    note = Column(String(255))
    created_at = Column(TIMESTAMP, default=func.current_timestamp())

    user = relationship("User", backref="reward_redemptions")
