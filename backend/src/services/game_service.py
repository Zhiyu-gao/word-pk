from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime
from uuid import uuid4
from ..models.user import User
from ..models.word import Word
from ..models.game_record import GameRecord
from ..schemas.game import GameStartRequest, GameAnswerRequest, GameAnswerResponse, RankingResponse
from .mistake_service import record_answer as record_mistake_answer
from typing import List, Dict
import random

active_games: Dict[str, dict] = {}

def build_question(db: Session, word: Word) -> dict:
    distractors = get_random_distractors(db, word, count=3)
    options = [word.meaning] + [d.meaning for d in distractors]
    random.shuffle(options)

    return {
        "id": word.id,
        "word": word.word,
        "options": options,
        "correct_index": options.index(word.meaning)
    }

def start_game(db: Session, user_id: int, request: GameStartRequest):
    words = get_random_words(db, count=10, level=request.level)
    
    if len(words) == 0:
        return {"error": "没有找到符合条件的单词"}
    
    game_data = {
        "game_id": str(uuid4()),
        "user_id": user_id,
        "words": words,
        "current_index": 0,
        "score": 0,
        "combo": 0,
        "correct_count": 0,
        "start_time": datetime.now(),
        "answers": [],
        "questions": {}
    }

    first_question = build_question(db, words[0])
    game_data["questions"][0] = first_question
    active_games[game_data["game_id"]] = game_data
    
    return {
        "game_id": game_data["game_id"],
        "current_index": 0,
        "total_words": len(words),
        "word": first_question,
        "time_limit": 10
    }

def submit_answer(db: Session, request: GameAnswerRequest, user_id: int | None = None):
    game_data = active_games.get(request.game_id)
    
    if not game_data:
        return {"error": "游戏不存在"}
    if user_id is not None and game_data["user_id"] != user_id:
        return {"error": "无权操作他人的对局"}
    
    current_index = game_data["current_index"]
    current_word = game_data["words"][current_index]
    current_question = game_data["questions"].get(current_index)
    selected_index = request.selected_index

    if request.word_id != current_word.id or not current_question:
        return {"error": "题目不匹配"}
    
    is_correct = selected_index == current_question["correct_index"]

    # 单选题答错/超时也同步进错题本，答对已收录词累计掌握进度
    selected_meaning = None
    if isinstance(selected_index, int) and 0 <= selected_index < len(current_question["options"]):
        selected_meaning = current_question["options"][selected_index]
    record_mistake_answer(db, game_data.get("user_id"), current_word, is_correct, selected_meaning, source="practice")
    db.commit()

    if is_correct:
        game_data["combo"] += 1
        game_data["correct_count"] += 1
        
        base_score = 10
        combo_bonus = game_data["combo"] * 5
        level_bonus = (current_word.level - 1) * 5
        time_bonus = 5
        
        points = base_score + combo_bonus + level_bonus + time_bonus
        game_data["score"] += points
    else:
        game_data["combo"] = 0
        points = 0
    
    game_data["answers"].append({
        "word_id": current_word.id,
        "is_correct": is_correct,
        "selected_index": selected_index
    })
    
    game_data["current_index"] += 1
    
    if game_data["current_index"] >= len(game_data["words"]):
        end_game(db, game_data)
        return {
            "is_correct": is_correct,
            "score": points,
            "combo": game_data["combo"],
            "time_bonus": 5 if is_correct else 0,
            "game_over": True,
            "final_score": game_data["score"],
            "correct_count": game_data["correct_count"]
        }
    
    next_index = game_data["current_index"]
    next_word = game_data["words"][next_index]
    next_question = build_question(db, next_word)
    game_data["questions"][next_index] = next_question
    
    return {
        "is_correct": is_correct,
        "score": points,
        "combo": game_data["combo"],
        "time_bonus": 5 if is_correct else 0,
        "game_over": False,
        "next_word": next_question
    }

def end_game(db: Session, game_data: dict):
    duration = int((datetime.now() - game_data["start_time"]).total_seconds())
    total_count = len(game_data["words"])
    is_win = game_data["correct_count"] >= total_count // 2 + 1
    
    record = GameRecord(
        user_id=game_data["user_id"],
        score=game_data["score"],
        correct_count=game_data["correct_count"],
        total_count=total_count,
        duration=duration,
        is_win=is_win
    )
    
    db.add(record)
    
    user = db.query(User).filter(User.id == game_data["user_id"]).first()
    if user:
        user.total_score += game_data["score"]
        user.total_games += 1
        if is_win:
            user.win_count += 1
            user.streak += 1
        else:
            user.streak = 0
    
    db.commit()
    del active_games[game_data["game_id"]]

def get_game_records(db: Session, user_id: int, limit: int = 10):
    records = db.query(GameRecord)\
        .filter(GameRecord.user_id == user_id)\
        .order_by(GameRecord.created_at.desc())\
        .limit(limit)\
        .all()
    
    return [record for record in records]

def get_ranking(db: Session, limit: int = 10):
    users = db.query(User).order_by(User.total_score.desc()).limit(limit).all()
    
    ranking = []
    for i, user in enumerate(users, 1):
        win_rate = user.win_count / user.total_games if user.total_games > 0 else 0.0
        ranking.append(RankingResponse(
            rank=i,
            user_id=user.id,
            nickname=user.nickname,
            avatar=user.avatar,
            total_score=user.total_score,
            win_rate=round(win_rate, 2),
            streak=user.streak
        ))
    
    return ranking

from .word_service import get_random_words, get_random_distractors
