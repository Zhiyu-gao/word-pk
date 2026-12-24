from pydantic import BaseModel, Field
from typing import List, Optional

class GameStartRequest(BaseModel):
    mode: str = Field(..., pattern="^(single|multi)$", description="游戏模式：single或multi")
    level: Optional[int] = Field(None, ge=1, le=5, description="难度等级1-5")

class GameAnswerRequest(BaseModel):
    game_id: str = Field(..., description="游戏ID")
    word_id: int = Field(..., description="单词ID")
    selected_index: int = Field(..., ge=-1, le=3, description="选中的选项索引，-1 表示超时")

class GameAnswerResponse(BaseModel):
    is_correct: bool
    score: int
    combo: int
    time_bonus: int

class GameRecordResponse(BaseModel):
    id: int
    user_id: int
    score: int
    correct_count: int
    total_count: int
    duration: int
    is_win: bool
    created_at: str

    class Config:
        from_attributes = True

class RankingResponse(BaseModel):
    rank: int
    user_id: int
    nickname: str
    avatar: Optional[str]
    total_score: int
    win_rate: float
    streak: int
