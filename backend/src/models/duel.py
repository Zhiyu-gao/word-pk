import enum

from sqlalchemy import TIMESTAMP, Column, Enum, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class DuelStatus(enum.Enum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"

class Duel(Base):
    __tablename__ = "duels"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    challenger_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    challenged_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(Enum(DuelStatus), default=DuelStatus.PENDING)
    challenger_score = Column(Integer, default=0)
    challenged_score = Column(Integer, default=0)
    winner_id = Column(Integer, ForeignKey("users.id"))
    source_mode = Column(String(20), default="official")
    official_levels = Column(String(50), default="1")
    book_ids = Column(String(255))
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    started_at = Column(TIMESTAMP)
    completed_at = Column(TIMESTAMP)
    settled_at = Column(TIMESTAMP)

    challenger = relationship("User", foreign_keys=[challenger_id], backref="duels_initiated")
    challenged = relationship("User", foreign_keys=[challenged_id], backref="duels_received")
    winner = relationship("User", foreign_keys=[winner_id])

class DuelRound(Base):
    __tablename__ = "duel_rounds"
    __table_args__ = (UniqueConstraint("duel_id", "round_number", name="uq_duel_round_number"),)

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    duel_id = Column(Integer, ForeignKey("duels.id"), nullable=False)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False)
    round_number = Column(Integer, nullable=False)
    challenger_answer = Column(Integer)
    challenged_answer = Column(Integer)
    challenger_correct = Column(Integer, default=0)
    challenged_correct = Column(Integer, default=0)
    challenger_started_at = Column(TIMESTAMP)
    challenged_started_at = Column(TIMESTAMP)
    challenger_answered_at = Column(TIMESTAMP)
    challenged_answered_at = Column(TIMESTAMP)
    time_limit = Column(Integer, default=13)

    duel = relationship("Duel", backref="rounds")
    word = relationship("Word")
