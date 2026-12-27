from sqlalchemy import Column, Integer, String, Text

from ..database import Base


class Word(Base):
    __tablename__ = "words"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    word = Column(String(100), unique=True, nullable=False)
    meaning = Column(Text, nullable=False)
    phonetic = Column(String(50))
    level = Column(Integer, default=1)
    category = Column(String(50))
    example = Column(Text)