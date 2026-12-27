from typing import List, Optional

from pydantic import BaseModel


class WordResponse(BaseModel):
    id: int
    word: str
    meaning: str
    phonetic: Optional[str]
    level: int
    category: Optional[str]
    example: Optional[str]

    class Config:
        from_attributes = True

class WordListResponse(BaseModel):
    words: List[WordResponse]
    total: int
    page: int
    limit: int