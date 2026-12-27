from sqlalchemy import TIMESTAMP, Column, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class UserWordProgress(Base):
    __tablename__ = "user_word_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "word_id", name="uq_user_word_progress"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False)
    seen_count = Column(Integer, default=1)
    first_seen_at = Column(TIMESTAMP, default=func.current_timestamp())
    last_seen_at = Column(TIMESTAMP, default=func.current_timestamp())

    user = relationship("User", backref="word_progress")
    word = relationship("Word")
