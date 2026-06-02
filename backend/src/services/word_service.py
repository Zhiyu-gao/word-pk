from sqlalchemy.orm import Session
from sqlalchemy import func
from ..models.word import Word
from ..schemas.words import WordResponse, WordListResponse
from typing import List, Optional

def get_words(db: Session, page: int = 1, limit: int = 20, level: Optional[int] = None, category: Optional[str] = None) -> WordListResponse:
    query = db.query(Word)
    
    if level:
        query = query.filter(Word.level == level)
    if category:
        query = query.filter(Word.category == category)
    
    total = query.count()
    words = query.offset((page - 1) * limit).limit(limit).all()
    
    return WordListResponse(
        words=[WordResponse.from_orm(word) for word in words],
        total=total,
        page=page,
        limit=limit
    )

def get_word_by_id(db: Session, word_id: int) -> Word | None:
    return db.query(Word).filter(Word.id == word_id).first()

def get_random_words(db: Session, count: int = 10, level: Optional[int] = None) -> List[Word]:
    query = db.query(Word)
    
    if level:
        query = query.filter(Word.level == level)
    
    return query.order_by(func.random()).limit(count).all()

def get_random_distractors(db: Session, correct_word: Word, count: int = 3) -> List[Word]:
    query = db.query(Word).filter(
        Word.id != correct_word.id,
        Word.level == correct_word.level
    )
    return query.order_by(func.random()).limit(count).all()