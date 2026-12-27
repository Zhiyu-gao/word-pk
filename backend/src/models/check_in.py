from sqlalchemy import TIMESTAMP, Column, Date, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class CheckIn(Base):
    __tablename__ = "check_ins"
    __table_args__ = (
        UniqueConstraint("user_id", "checkin_date", name="uq_check_ins_user_date"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    checkin_date = Column(Date, nullable=False)
    streak_days = Column(Integer, default=1)
    reward_score = Column(Integer, default=0)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())

    user = relationship("User", backref="check_ins")
