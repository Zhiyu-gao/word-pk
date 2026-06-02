import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from src.database import Base

load_dotenv()

MYSQL_USER = os.getenv("MYSQL_USER", "root")
MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD", "")
MYSQL_HOST = os.getenv("MYSQL_HOST", "localhost")
MYSQL_PORT = os.getenv("MYSQL_PORT", "3306")
MYSQL_DB = os.getenv("MYSQL_DB", "word_pk")

SQLALCHEMY_DATABASE_URL = f"mysql+pymysql://{MYSQL_USER}:{MYSQL_PASSWORD}@{MYSQL_HOST}:{MYSQL_PORT}/{MYSQL_DB}"
engine = create_engine(SQLALCHEMY_DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

words_data = [
    {"word": "apple", "meaning": "苹果", "phonetic": "/ˈæpl/", "level": 1, "category": "CET4", "example": "I eat an apple every day."},
    {"word": "banana", "meaning": "香蕉", "phonetic": "/bəˈnænə/", "level": 1, "category": "CET4", "example": "Bananas are rich in potassium."},
    {"word": "computer", "meaning": "电脑", "phonetic": "/kəmˈpjuːtər/", "level": 1, "category": "CET4", "example": "I use my computer every day."},
    {"word": "difficult", "meaning": "困难的", "phonetic": "/ˈdɪfɪkəlt/", "level": 2, "category": "CET4", "example": "This problem is very difficult."},
    {"word": "education", "meaning": "教育", "phonetic": "/ˌedʒuˈkeɪʃn/", "level": 2, "category": "CET4", "example": "Education is very important."},
    {"word": "fantastic", "meaning": "极好的", "phonetic": "/fænˈtæstɪk/", "level": 2, "category": "CET4", "example": "That was a fantastic performance!"},
    {"word": "government", "meaning": "政府", "phonetic": "/ˈɡʌvərnmənt/", "level": 3, "category": "CET6", "example": "The government announced new policies."},
    {"word": "hospital", "meaning": "医院", "phonetic": "/ˈhɑːspɪtl/", "level": 1, "category": "CET4", "example": "He works at the local hospital."},
    {"word": "important", "meaning": "重要的", "phonetic": "/ɪmˈpɔːrtnt/", "level": 1, "category": "CET4", "example": "This meeting is very important."},
    {"word": "journey", "meaning": "旅程", "phonetic": "/ˈdʒɜːrni/", "level": 2, "category": "CET4", "example": "The journey took three hours."},
    {"word": "knowledge", "meaning": "知识", "phonetic": "/ˈnɑːlɪdʒ/", "level": 3, "category": "CET6", "example": "Knowledge is power."},
    {"word": "language", "meaning": "语言", "phonetic": "/ˈlæŋɡwɪdʒ/", "level": 1, "category": "CET4", "example": "English is a global language."},
    {"word": "mountain", "meaning": "山", "phonetic": "/ˈmaʊntən/", "level": 1, "category": "CET4", "example": "We climbed the mountain together."},
    {"word": "necessary", "meaning": "必要的", "phonetic": "/ˈnesəseri/", "level": 2, "category": "CET4", "example": "Sleep is necessary for health."},
    {"word": "opportunity", "meaning": "机会", "phonetic": "/ˌɑːpərˈtuːnəti/", "level": 3, "category": "CET6", "example": "This is a great opportunity."},
    {"word": "perfect", "meaning": "完美的", "phonetic": "/ˈpɜːrfɪkt/", "level": 2, "category": "CET4", "example": "She speaks perfect English."},
    {"word": "question", "meaning": "问题", "phonetic": "/ˈkwestʃən/", "level": 1, "category": "CET4", "example": "Do you have any questions?"},
    {"word": "recognize", "meaning": "认出", "phonetic": "/ˈrekəɡnaɪz/", "level": 3, "category": "CET6", "example": "I didn't recognize him at first."},
    {"word": "situation", "meaning": "情况", "phonetic": "/ˌsɪtʃuˈeɪʃn/", "level": 2, "category": "CET4", "example": "The situation is getting better."},
    {"word": "technology", "meaning": "技术", "phonetic": "/tekˈnɑːlədʒi/", "level": 3, "category": "CET6", "example": "Technology is changing rapidly."},
    {"word": "understand", "meaning": "理解", "phonetic": "/ˌʌndərˈstænd/", "level": 1, "category": "CET4", "example": "I understand what you mean."},
    {"word": "vocabulary", "meaning": "词汇", "phonetic": "/voʊˈkæbjəleri/", "level": 3, "category": "CET6", "example": "Building vocabulary takes time."},
    {"word": "wonderful", "meaning": "精彩的", "phonetic": "/ˈwʌndərfl/", "level": 2, "category": "CET4", "example": "We had a wonderful time."},
    {"word": "excellent", "meaning": "优秀的", "phonetic": "/ˈeksələnt/", "level": 2, "category": "CET4", "example": "She did an excellent job."},
    {"word": "yesterday", "meaning": "昨天", "phonetic": "/ˈjestərdeɪ/", "level": 1, "category": "CET4", "example": "I met him yesterday."},
    {"word": "adventure", "meaning": "冒险", "phonetic": "/ədˈventʃər/", "level": 3, "category": "CET6", "example": "Life is an adventure."},
    {"word": "beautiful", "meaning": "美丽的", "phonetic": "/ˈbjuːtɪfl/", "level": 1, "category": "CET4", "example": "What a beautiful day!"},
    {"word": "challenge", "meaning": "挑战", "phonetic": "/ˈtʃælɪndʒ/", "level": 3, "category": "CET6", "example": "This is a big challenge."},
    {"word": "dangerous", "meaning": "危险的", "phonetic": "/ˈdeɪndʒərəs/", "level": 2, "category": "CET4", "example": "It's dangerous to drive fast."},
    {"word": "experience", "meaning": "经验", "phonetic": "/ɪkˈspɪriəns/", "level": 2, "category": "CET4", "example": "She has rich experience."},
]

def init_db():
    from src.models.word import Word
    from src.models.user import User, RoleEnum
    
    db = SessionLocal()
    
    for word_data in words_data:
        existing_word = db.query(Word).filter(Word.word == word_data["word"]).first()
        if not existing_word:
            new_word = Word(**word_data)
            db.add(new_word)
    
    admin_email = "admin@example.com"
    admin_exist = db.query(User).filter(User.email == admin_email).first()
    if not admin_exist:
        import bcrypt
        hashed_pwd = bcrypt.hashpw("admin123".encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
        admin_user = User(
            email=admin_email,
            password=hashed_pwd,
            nickname="管理员",
            role=RoleEnum.ADMIN
        )
        db.add(admin_user)
        print("管理员账号已创建：admin@example.com / admin123")
    
    db.commit()
    db.close()
    print("数据库初始化完成！")

if __name__ == "__main__":
    init_db()