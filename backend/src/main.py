from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .api import auth, words, game, admin, friend, chat, duel, vocab_books, ws, check_in, rewards, board
from .database import engine, Base

Base.metadata.create_all(bind=engine)

app = FastAPI(title="单词大作战 API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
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
app.include_router(vocab_books.router, prefix="/api/vocab-books", tags=["词汇本"])
app.include_router(check_in.router, prefix="/api/check-in", tags=["签到"])
app.include_router(rewards.router, prefix="/api/rewards", tags=["兑奖"])
app.include_router(board.router, prefix="/api/board", tags=["留言板"])
app.include_router(ws.router, tags=["实时"])

@app.get("/")
def read_root():
    return {"message": "欢迎来到单词大作战 API"}
