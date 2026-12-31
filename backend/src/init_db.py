"""初始化数据库：建表 + 导入官方词库 + 写入 单词闯关关卡。

旧版本这里把 MySQL 连接串写死了，和 src/database.py 的 SQLite 默认配置不一致，
导致新机器一跑 init_db 就报错。现在统一复用 src.database 的 engine/SessionLocal。
"""
import os
import sys

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv  # noqa: I001
from src import models  # noqa: F401  确保所有表已注册
from src.database import Base, SessionLocal, engine
from src.models.user import RoleEnum, User
from src.services.ai_game_service import seed_ai_stages

load_dotenv()

# 保留少量示例词（正式词库已由 data/official_words.py + WordNet 脚本导入）
SAMPLE_WORDS = [
    {"word": "apple", "meaning": "苹果", "phonetic": "/ˈæpl/", "level": 1, "category": "CET4", "example": "I eat an apple every day."},
    {"word": "banana", "meaning": "香蕉", "phonetic": "/bəˈnænə/", "level": 1, "category": "CET4", "example": "Bananas are rich in potassium."},
    {"word": "computer", "meaning": "电脑", "phonetic": "/kəmˈpjuːtər/", "level": 1, "category": "CET4", "example": "I use my computer every day."},
    {"word": "difficult", "meaning": "困难的", "phonetic": "/ˈdɪfɪkəlt/", "level": 2, "category": "CET4", "example": "This problem is very difficult."},
    {"word": "education", "meaning": "教育", "phonetic": "/ˌedʒuˈkeɪʃn/", "level": 2, "category": "CET4", "example": "Education is very important."},
    {"word": "government", "meaning": "政府", "phonetic": "/ˈɡʌvərnmənt/", "level": 3, "category": "CET6", "example": "The government announced new policies."},
]


def init_db():
    from src.models.word import Word

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        for word_data in SAMPLE_WORDS:
            if not db.query(Word).filter(Word.word == word_data["word"]).first():
                db.add(Word(**word_data))

        admin_email = "admin@example.com"
        if not db.query(User).filter(User.email == admin_email).first():
            import bcrypt
            hashed_pwd = bcrypt.hashpw("admin123".encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
            db.add(User(email=admin_email, password=hashed_pwd, nickname="admin", role=RoleEnum.ADMIN))
            print("管理员账号已创建：admin@example.com / admin123")

        db.commit()
        seed_ai_stages(db)
        print("数据库初始化完成！")
    finally:
        db.close()


if __name__ == "__main__":
    init_db()