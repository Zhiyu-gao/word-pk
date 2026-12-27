import random
from typing import List, Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..models.user_word_progress import UserWordProgress
from ..models.vocab_book import VocabBook, VocabBookWord
from ..models.word import Word
from ..schemas.words import WordListResponse, WordResponse


def official_word_filter():
    """官方词库：排除用户自定义词汇本里的 CUSTOM 词。"""
    return or_(Word.category.is_(None), Word.category != "CUSTOM")


def get_words(db: Session, page: int = 1, limit: int = 20, level: Optional[int] = None, category: Optional[str] = None) -> WordListResponse:
    query = db.query(Word)
    
    if level:
        query = query.filter(Word.level == level)
    if category:
        query = query.filter(Word.category == category)
    
    total = query.count()
    words = query.order_by(Word.id).offset((page - 1) * limit).limit(limit).all()
    
    return WordListResponse(
        words=[WordResponse.from_orm(word) for word in words],
        total=total,
        page=page,
        limit=limit
    )

def get_word_by_id(db: Session, word_id: int) -> Word | None:
    return db.query(Word).filter(Word.id == word_id).first()

def get_random_words(db: Session, count: int = 10, level: Optional[int] = None) -> List[Word]:
    query = db.query(Word).filter(official_word_filter())
    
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
    """按词库来源随机抽词。

    优化点：只查 word_id（整数）再做集合运算 + Python random.sample，
    避免旧实现把几千个完整 Word 对象全部读进内存、再在 SQL 里做大规模 IN。
    """
    book_ids = book_ids or []
    if level and not levels:
        levels = [level]

    word_ids: set[int] = set()

    if source_mode == "mistakes" and user_id:
        from ..models.mistake import UserMistake

        rows = db.query(UserMistake.word_id, UserMistake.mastered).filter(
            UserMistake.user_id == user_id
        ).order_by(UserMistake.mastered.asc()).all()
        active_ids = [word_id for (word_id, mastered) in rows if not mastered]
        # 优先用“待巩固”的错题；都掌握了就用全部错题，保证仍可出题
        word_ids.update(active_ids or [word_id for (word_id, _m) in rows])

    if source_mode in ["official", "mixed"]:
        query = db.query(Word.id).filter(official_word_filter())
        if levels:
            query = query.filter(Word.level.in_(levels))
        word_ids.update(word_id for (word_id,) in query.all())

    if user_id and source_mode in ["custom", "mixed"] and book_ids:
        custom_rows = db.query(VocabBookWord.word_id).join(
            VocabBook, VocabBook.id == VocabBookWord.book_id
        ).filter(VocabBook.user_id == user_id, VocabBook.id.in_(book_ids)).all()
        word_ids.update(word_id for (word_id,) in custom_rows)

    if not word_ids:
        return []

    if user_id and track_progress:
        seen_ids = {
            word_id for (word_id,) in db.query(UserWordProgress.word_id)
            .filter(UserWordProgress.user_id == user_id).all()
        }
        if review:
            word_ids &= seen_ids
        else:
            fresh_ids = word_ids - seen_ids
            # 该来源的词全部刷完后，回退到全量，避免抽词为空
            word_ids = fresh_ids or word_ids
        if not word_ids:
            return []

    chosen_ids = random.sample(list(word_ids), min(count, len(word_ids)))
    words = db.query(Word).filter(Word.id.in_(chosen_ids)).all()
    random.shuffle(words)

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
        official_word_filter(),
    )
    return query.order_by(func.random()).limit(count).all()