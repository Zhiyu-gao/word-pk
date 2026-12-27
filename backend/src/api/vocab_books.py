from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.vocab_book import VocabBook, VocabBookWord
from ..models.word import Word
from .auth import get_current_user

router = APIRouter()


class VocabBookCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    description: str | None = None


class VocabWordCreate(BaseModel):
    word: str = Field(..., min_length=1, max_length=100)
    meaning: str = Field(..., min_length=1)
    phonetic: str | None = None
    example: str | None = None


def serialize_book(book: VocabBook):
    import json

    try:
        meta = json.loads(book.meta) if getattr(book, "meta", None) else {}
    except Exception:
        meta = {}
    return {
        "id": book.id,
        "name": book.name,
        "description": book.description,
        "kind": getattr(book, "kind", None) or "custom",
        "meta": meta,
        "word_count": len(book.book_words),
        "created_at": book.created_at,
    }


def serialize_word(word: Word):
    return {
        "id": word.id,
        "word": word.word,
        "meaning": word.meaning,
        "phonetic": word.phonetic,
        "level": word.level,
        "category": word.category,
        "example": word.example,
    }


@router.get("/")
def list_books(user=Depends(get_current_user), db: Session = Depends(get_db)):
    books = db.query(VocabBook).filter(VocabBook.user_id == user.id).order_by(VocabBook.created_at.desc()).all()
    return {"success": True, "data": [serialize_book(book) for book in books]}


@router.post("/")
def create_book(request: VocabBookCreate, user=Depends(get_current_user), db: Session = Depends(get_db)):
    book = VocabBook(
        user_id=user.id,
        name=request.name.strip(),
        description=request.description,
    )
    db.add(book)
    db.commit()
    db.refresh(book)
    return {"success": True, "data": serialize_book(book)}


@router.get("/{book_id}")
def get_book(book_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    book = db.query(VocabBook).filter(VocabBook.id == book_id, VocabBook.user_id == user.id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="词汇本不存在")

    return {
        "success": True,
        "data": {
            **serialize_book(book),
            "words": [serialize_word(item.word) for item in book.book_words],
        },
    }


@router.post("/{book_id}/words")
def add_word(book_id: int, request: VocabWordCreate, user=Depends(get_current_user), db: Session = Depends(get_db)):
    book = db.query(VocabBook).filter(VocabBook.id == book_id, VocabBook.user_id == user.id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="词汇本不存在")

    normalized = request.word.strip()
    word = db.query(Word).filter(Word.word == normalized).first()
    if not word:
        word = Word(
            word=normalized,
            meaning=request.meaning.strip(),
            phonetic=request.phonetic,
            level=1,
            category="CUSTOM",
            example=request.example,
        )
        db.add(word)
        db.commit()
        db.refresh(word)

    existing = db.query(VocabBookWord).filter(
        VocabBookWord.book_id == book.id,
        VocabBookWord.word_id == word.id,
    ).first()
    if not existing:
        db.add(VocabBookWord(book_id=book.id, word_id=word.id))
        db.commit()

    return {"success": True, "data": serialize_word(word)}
