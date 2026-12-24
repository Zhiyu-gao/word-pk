from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from .api import auth, words, game, admin, friend, chat, duel, vocab_books, ws, check_in, rewards, board, ai_game, mistakes, ocr, match
from .database import engine, Base, SessionLocal

# 注册所有模型后建表（含 AI 对战 / AI 闯关 / 错题本相关表）
from . import models  # noqa: F401
from .services.ai_game_service import seed_ai_stages
from .services.mistake_service import record_answer  # noqa: F401  确保错题服务模块可被导入

Base.metadata.create_all(bind=engine)


def ensure_sqlite_columns():
    """轻量迁移：老 SQLite 库补上 vocab_books 的 kind/meta 列（新库已由 create_all 建好）。"""
    inspector = inspect(engine)
    if "vocab_books" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("vocab_books")}
    with engine.begin() as conn:
        if "kind" not in columns:
            conn.execute(text("ALTER TABLE vocab_books ADD COLUMN kind VARCHAR(20) DEFAULT 'custom'"))
        if "meta" not in columns:
            conn.execute(text("ALTER TABLE vocab_books ADD COLUMN meta TEXT"))


ensure_sqlite_columns()
seed_ai_stages()

app = FastAPI(title="单词大作战 API", version="1.1.0")

# 前端用 Authorization 头传 JWT，不依赖 Cookie；关闭 credentials 以符合 CORS 规范
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["认证"])
app.include_router(words.router, prefix="/api/words", tags=["单词"])
app.include_router(game.router, prefix="/api/game", tags=["游戏"])
app.include_router(admin.router, prefix="/api/admin", tags=["管理员"])
app.include_router(friend.router, prefix="/api/friend", tags=["好友"])
app.include_router(chat.router, prefix="/api/chat", tags=["聊天"])
app.include_router(duel.router, prefix="/api/duel", tags=["对战"])
app.include_router(match.router, prefix="/api/match", tags=["匹配与天梯"])
app.include_router(ai_game.router, prefix="/api/ai", tags=["AI 对战与闯关"])
app.include_router(mistakes.router, prefix="/api/mistakes", tags=["错题本"])
app.include_router(ocr.router, prefix="/api/ocr", tags=["手写识别"])
app.include_router(vocab_books.router, prefix="/api/vocab-books", tags=["词汇本"])
app.include_router(check_in.router, prefix="/api/check-in", tags=["签到"])
app.include_router(rewards.router, prefix="/api/rewards", tags=["兑奖"])
app.include_router(board.router, prefix="/api/board", tags=["留言板"])
app.include_router(ws.router, tags=["实时"])


@app.get("/")
def read_root():
    return {"message": "欢迎来到单词大作战 API"}


@app.get("/api/health")
def health():
    from sqlalchemy import func
    from .models.word import Word
    from .services.ai_service import get_ai_status

    db = SessionLocal()
    try:
        word_count = db.query(func.count(Word.id)).scalar()
    finally:
        db.close()
    ai = get_ai_status()
    from .services.ocr_service import get_ocr_status
    ocr_info = get_ocr_status()
    return {
        "status": "ok",
        "words": word_count,
        "ai": {"online": ai["online"], "model": ai["model"], "base_url": ai["base_url"]},
        "ocr": {"online": ocr_info["online"], "model": ocr_info["model"], "base_url": ocr_info["base_url"]},
    }