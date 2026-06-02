from sqlalchemy import Boolean, Column, Integer, String, TIMESTAMP
from sqlalchemy.sql import func

from ..database import Base


class RewardPrize(Base):
    __tablename__ = "reward_prizes"

    id = Column(String(50), primary_key=True)
    name = Column(String(100), nullable=False)
    cost_points = Column(String(80), nullable=False)
    cost_label = Column(String(100), nullable=False)
    description = Column(String(255), nullable=False)
    delivery_note = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    display_order = Column(Integer, default=0, nullable=False)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    updated_at = Column(TIMESTAMP, default=func.current_timestamp(), onupdate=func.current_timestamp())
