from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas.words import WordListResponse, WordResponse
from ..services.word_service import (
    get_random_words,
    get_random_words_by_source,
    get_word_by_id,
    get_words,
)
from .auth import get_current_user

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
    source_mode: str = Query("official", pattern="^(official|custom|mixed)$"),
    book_ids: str | None = None,
    db: Session = Depends(get_db)
):
    words = get_random_words(db, count=count, level=level)
    return {
        "success": True,
        "data": [WordResponse.from_orm(word) for word in words]
    }

@router.get("/random/source")
def random_words_by_source(
    count: int = Query(10, ge=1, le=50),
    level: Optional[int] = Query(None, ge=1, le=5),
    source_mode: str = Query("official", pattern="^(official|custom|mixed|mistakes)$"),
    book_ids: str | None = None,
    review: bool = Query(False),
    user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ids = [int(item) for item in (book_ids or "").split(",") if item.strip().isdigit()]
    words = get_random_words_by_source(
        db,
        user_id=user.id,
        count=count,
        level=level,
        source_mode=source_mode,
        book_ids=ids,
        review=review,
        track_progress=True,
    )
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
