import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

load_dotenv()

# 优先读取 DATABASE_URL：
#   MySQL 示例 -> mysql+pymysql://user:password@host:3306/word_pk
# 本机未安装 MySQL，默认使用 SQLite 本地文件，零外部依赖即可启动
SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./word_pk.db")

# SQLite 默认禁止跨线程使用同一连接，FastAPI 多线程访问需要关闭该限制
connect_args = (
    {"check_same_thread": False}
    if SQLALCHEMY_DATABASE_URL.startswith("sqlite")
    else {}
)

engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()