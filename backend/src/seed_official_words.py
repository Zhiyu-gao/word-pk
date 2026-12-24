from .database import SessionLocal
from .models.word import Word
from .data.official_words import OFFICIAL_WORDS


def seed_official_words():
    db = SessionLocal()
    try:
        created = 0
        updated = 0
        for word, meaning, level, category, example in OFFICIAL_WORDS:
            existing = db.query(Word).filter(Word.word == word).first()
            if existing:
                existing.meaning = meaning
                existing.level = level
                existing.category = category
                existing.example = example
                updated += 1
            else:
                db.add(Word(
                    word=word,
                    meaning=meaning,
                    level=level,
                    category=category,
                    example=example,
                ))
                created += 1
        db.commit()
        print({"created": created, "updated": updated, "total": len(OFFICIAL_WORDS)})
    finally:
        db.close()


if __name__ == "__main__":
    seed_official_words()
