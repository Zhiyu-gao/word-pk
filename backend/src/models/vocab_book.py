from sqlalchemy import Column, ForeignKey, Integer, String, Text, TIMESTAMP
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from ..database import Base


class VocabBook(Base):
    __tablename__ = "vocab_books"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String(80), nullable=False)
    description = Column(Text)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())

    user = relationship("User", backref="vocab_books")


class VocabBookWord(Base):
    __tablename__ = "vocab_book_words"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    book_id = Column(Integer, ForeignKey("vocab_books.id"), nullable=False)
    word_id = Column(Integer, ForeignKey("words.id"), nullable=False)
    created_at = Column(TIMESTAMP, default=func.current_timestamp())

    book = relationship("VocabBook", backref="book_words")
    word = relationship("Word")
