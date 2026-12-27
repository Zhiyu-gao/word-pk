from sqlalchemy import (
    TIMESTAMP,
    Boolean,
    Column,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..database import Base


class AIBattle(Base):
    """玩家与本地大模型的一局对战。"""
    __tablename__ = "ai_battles"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    ai_level = Column(Integer, default=1)
    ai_name = Column(String(50), default="AI 对手")
    ai_title = Column(String(50), default="见习词灵")
    source_mode = Column(String(20), default="official")
    official_levels = Column(String(50), default="1")
    book_ids = Column(String(255))
    status = Column(String(20), default="in_progress")  # in_progress / completed
    question_count = Column(Integer, default=10)
    user_score = Column(Integer, default=0)
    ai_score = Column(Integer, default=0)
    winner = Column(String(10))  # user / ai / draw
    ai_comment = Column(Text)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    completed_at = Column(TIMESTAMP)

    user = relationship("User")
    rounds = relationship("AIBattleRound", back_populates="battle", order_by="AIBattleRound.round_number")


class AIBattleRound(Base):
    __tablename__ = "ai_battle_rounds"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    battle_id = Column(Integer, ForeignKey("ai_battles.id"), nullable=False, index=True)
    round_number = Column(Integer, nullable=False)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False)
    options = Column(Text, nullable=False)  # JSON 数组：4 个中文释义
    user_answer = Column(String(200))
    user_correct = Column(Integer, default=0)
    user_score = Column(Integer, default=0)
    ai_answer = Column(String(200))
    ai_correct = Column(Integer, default=0)
    ai_score = Column(Integer, default=0)
    ai_latency_ms = Column(Integer, default=0)
    ai_source = Column(String(20))  # llm / fallback

    battle = relationship("AIBattle", back_populates="rounds")
    word = relationship("Word")


class AIStage(Base):
    """AI 闯关关卡配置。"""
    __tablename__ = "ai_stages"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    stage_number = Column(Integer, unique=True, nullable=False)
    name = Column(String(60), nullable=False)
    description = Column(String(255))
    boss_name = Column(String(50), nullable=False)
    ai_level = Column(Integer, default=1)  # 复用 AI_LEVELS 的速度/手滑参数
    word_level = Column(Integer, default=1)  # 官方词库等级 1-5
    question_count = Column(Integer, default=5)
    pass_correct = Column(Integer, default=3)
    reward_points = Column(Integer, default=20)
    time_limit = Column(Integer, default=13)


class AIStageProgress(Base):
    """玩家每关的最佳成绩：星级、最高分、是否通关。"""
    __tablename__ = "ai_stage_progress"
    __table_args__ = (UniqueConstraint("user_id", "stage_id", name="uq_ai_stage_progress_user_stage"),)

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    stage_id = Column(Integer, ForeignKey("ai_stages.id"), nullable=False)
    cleared = Column(Boolean, default=False)
    stars = Column(Integer, default=0)
    best_score = Column(Integer, default=0)
    best_correct = Column(Integer, default=0)
    best_ai_score = Column(Integer, default=0)
    attempts = Column(Integer, default=0)
    updated_at = Column(TIMESTAMP, default=func.current_timestamp(), onupdate=func.current_timestamp())

    stage = relationship("AIStage")


class AIStageRun(Base):
    """一次闯关尝试。"""
    __tablename__ = "ai_stage_runs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    stage_id = Column(Integer, ForeignKey("ai_stages.id"), nullable=False)
    status = Column(String(20), default="in_progress")
    score = Column(Integer, default=0)
    correct_count = Column(Integer, default=0)
    ai_score = Column(Integer, default=0)
    ai_correct_count = Column(Integer, default=0)
    stars = Column(Integer, default=0)
    cleared = Column(Boolean, default=False)
    reward_granted = Column(Integer, default=0)
    ai_comment = Column(Text)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())
    completed_at = Column(TIMESTAMP)

    user = relationship("User")
    stage = relationship("AIStage")
    rounds = relationship("AIStageRunRound", back_populates="run", order_by="AIStageRunRound.round_number")


class AIStageRunRound(Base):
    __tablename__ = "ai_stage_run_rounds"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    run_id = Column(Integer, ForeignKey("ai_stage_runs.id"), nullable=False, index=True)
    round_number = Column(Integer, nullable=False)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False)
    options = Column(Text, nullable=False)
    user_answer = Column(String(200))
    user_correct = Column(Integer, default=0)
    user_score = Column(Integer, default=0)
    ai_answer = Column(String(200))
    ai_correct = Column(Integer, default=0)
    ai_score = Column(Integer, default=0)
    ai_latency_ms = Column(Integer, default=0)
    ai_source = Column(String(20))

    run = relationship("AIStageRun", back_populates="rounds")
    word = relationship("Word")