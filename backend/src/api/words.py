from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from ..schemas.words import WordResponse, WordListResponse
from ..services.word_service import get_words, get_word_by_id, get_random_words
from ..database import get_db
from typing import Optional

router = APIRouter()

@router.get("/", response_model=WordListResponse)
def list_words(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    level: Optional[int] = Query(None, ge=1, le=5),
    category: Optional[str] = None,
    db: Session = Depends(get_db)
):
    result = get_words(db, page=page, limit=limit, level=level, category=category)
    return result

@router.get("/random")
def random_words(
    count: int = Query(10, ge=1, le=50),
    level: Optional[int] = Query(None, ge=1, le=5),
    db: Session = Depends(get_db)
):
    words = get_random_words(db, count=count, level=level)
    return {
        "success": True,
        "data": [WordResponse.from_orm(word) for word in words]
    }

@router.get("/{word_id}", response_model=WordResponse)
def get_word(word_id: int, db: Session = Depends(get_db)):
    word = get_word_by_id(db, word_id)
    if not word:
        raise HTTPException(status_code=404, detail="单词不存在")
    return WordResponse.from_orm(word)