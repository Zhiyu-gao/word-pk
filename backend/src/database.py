import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

load_dotenv()

# 生产环境通过 DATABASE_URL 使用 MySQL，例如：
#   mysql+pymysql://user:password@host:3306/word_pk?charset=utf8mb4
# 本地快速启动/单测仍可回退到 SQLite 文件，零外部依赖。
SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./word_pk.db")
IS_SQLITE = SQLALCHEMY_DATABASE_URL.startswith("sqlite")

engine_kwargs = {}
if IS_SQLITE:
    # SQLite 默认禁止跨线程使用同一连接，FastAPI 多线程访问需要关闭该限制
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # MySQL 长连接可能被 wait_timeout 回收，开启预检查并定期回收连接。
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 1800

engine = create_engine(SQLALCHEMY_DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
