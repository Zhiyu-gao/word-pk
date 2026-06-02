from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from ..models.word import Word
from ..schemas.words import WordResponse, WordListResponse
from typing import List, Optional
from ..models.vocab_book import VocabBook, VocabBookWord
from ..models.user_word_progress import UserWordProgress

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
    query = db.query(Word).filter(or_(Word.category.is_(None), Word.category != "CUSTOM"))
    
    if level:
        query = query.filter(Word.level == level)
    
    return query.order_by(func.random()).limit(count).all()

def get_random_words_by_source(
    db: Session,
    user_id: int | None,
    count: int = 10,
    level: Optional[int] = None,
    levels: list[int] | None = None,
    source_mode: str = "official",
    book_ids: list[int] | None = None,
    review: bool = False,
    track_progress: bool = False,
) -> List[Word]:
    book_ids = book_ids or []
    if level and not levels:
        levels = [level]
    word_ids: set[int] = set()

    if source_mode in ["official", "mixed"]:
        query = db.query(Word).filter(or_(Word.category.is_(None), Word.category != "CUSTOM"))
        if levels:
            query = query.filter(Word.level.in_(levels))
        for word in query.all():
            word_ids.add(word.id)

    if user_id and source_mode in ["custom", "mixed"] and book_ids:
        custom_words = db.query(Word).join(VocabBookWord, VocabBookWord.word_id == Word.id)\
            .join(VocabBook, VocabBook.id == VocabBookWord.book_id)\
            .filter(VocabBook.user_id == user_id, VocabBook.id.in_(book_ids)).all()
        for word in custom_words:
            word_ids.add(word.id)

    if not word_ids:
        return []

    query = db.query(Word).filter(Word.id.in_(word_ids))

    if user_id and track_progress:
        seen_word_ids = db.query(UserWordProgress.word_id).filter(UserWordProgress.user_id == user_id)
        if review:
            query = query.filter(Word.id.in_(seen_word_ids))
        else:
            query = query.filter(~Word.id.in_(seen_word_ids))

    words = query.order_by(func.random()).limit(count).all()

    if user_id and track_progress and words:
        mark_words_seen(db, user_id, [word.id for word in words])

    return words


def mark_words_seen(db: Session, user_id: int, word_ids: list[int]):
    existing = db.query(UserWordProgress).filter(
        UserWordProgress.user_id == user_id,
        UserWordProgress.word_id.in_(word_ids),
    ).all()
    existing_by_word_id = {item.word_id: item for item in existing}

    for word_id in word_ids:
        progress = existing_by_word_id.get(word_id)
        if progress:
            progress.seen_count += 1
            progress.last_seen_at = func.current_timestamp()
        else:
            db.add(UserWordProgress(user_id=user_id, word_id=word_id, seen_count=1))

    db.commit()

def get_random_distractors(db: Session, correct_word: Word, count: int = 3) -> List[Word]:
    query = db.query(Word).filter(
        Word.id != correct_word.id,
        Word.level == correct_word.level,
        or_(Word.category.is_(None), Word.category != "CUSTOM"),
    )
    return query.order_by(func.random()).limit(count).all()
