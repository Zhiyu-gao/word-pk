"""天梯 Elo 评分 + 实时对战匹配算法。

一、Elo 天梯（rating）
  - 初始 1200 分；期望胜率 E = 1 / (1 + 10^((R_对手 - R_我) / 400))；
  - 新分 R' = R + K × (实际得分 - E)，实际得分：赢 1、平 0.5、输 0；
  - K 值按场次递减（新手 40、10 场后 32、30 场后 24），让新玩家更快收敛、老玩家更稳；
  - 好友对战（含匹配到的对战）用双方当前分；AI 对战把 AI 等级折算成固定分（Lv1 980 → Lv5 1500）。
  - 段位：青铜 <1100 ≤ 白银 <1220 ≤ 黄金 <1360 ≤ 铂金 <1500 ≤ 钻石。

二、匹配队列（Matchmaking）
  在内存队列里等对手的玩家，每人有一个随等待时间扩张的可接受分差窗口：
      window(t) = min(400, 100 + 10 × t 秒)
  新玩家入队时，对所有正在等待的玩家计算匹配代价：
      cost = |R_我 - R_对手| + 40 × [词库来源不同] - 0.2 × min(对手等待秒数, 60)
  在窗口范围内的对手里取代价最小者，直接创建一场 ACCEPTED 状态的对战并生成 10 道题，
  通过 WebSocket 给双方推 match_found；客户端也可以轮询 /api/match/status。
  除了入队时尝试配对，每次 /api/match/status 轮询也会让队列中已经满足窗口条件的玩家自动配对；
  等满 30 秒还没匹配到人时，status 返回 ai_fallback_ready=true 和按当前分推荐的 AI 等级，
  前端可以直接转入本地 AI 陪练（规则引擎），避免无限空等。
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from ..models.duel import Duel, DuelRound, DuelStatus
from ..models.player_rating import PlayerRating
from ..models.user import User
from ..services.word_service import get_random_words_by_source
from ..services.ws_manager import ws_manager

# ------------------------------ Elo 参数 ------------------------------
INITIAL_RATING = 1200.0
K_NEW = 40.0        # 前 10 场
K_MID = 32.0        # 10~29 场
K_OLD = 24.0        # 30 场以后
AI_LEVEL_RATINGS = {1: 980.0, 2: 1100.0, 3: 1220.0, 4: 1360.0, 5: 1500.0}
# 段位从高到低：(下限, 中文名, 英文 key)
TIERS = (
    (1500.0, "钻石", "diamond"),
    (1360.0, "铂金", "platinum"),
    (1220.0, "黄金", "gold"),
    (1100.0, "白银", "silver"),
    (float("-inf"), "青铜", "bronze"),
)

# ------------------------------ 匹配参数 ------------------------------
QUEUE_BASE_WINDOW = 100.0   # 刚入队时可接受的分差（Elo 分）
QUEUE_WINDOW_STEP = 10.0    # 每多等 1 秒，窗口扩大 10 分
QUEUE_MAX_WINDOW = 400.0    # 窗口上限 400 分
SOURCE_MISMATCH_PENALTY = 40.0
WAIT_PRIORITY_BONUS = 0.2   # 等待越久越优先被选中（每分钟最多减 60*0.2=12 代价分）
WAIT_PRIORITY_CAP = 60.0
AI_FALLBACK_SECONDS = 30.0
QUEUE_STALE_SECONDS = 300.0
RECENT_MATCH_TTL_SECONDS = 120.0
DUEL_TIME_LIMIT = 13
DUEL_ROUNDS = 10
VALID_SOURCE_MODES = ("official", "mistakes", "custom", "mixed")


# ------------------------------ Elo ------------------------------

def tier_of(rating: float) -> dict:
    for threshold, name, key in TIERS:
        if rating >= threshold:
            return {"name": name, "key": key}
    return {"name": "青铜", "key": "bronze"}


def k_factor(games: int) -> float:
    if games < 10:
        return K_NEW
    if games < 30:
        return K_MID
    return K_OLD


def expected_score(rating_a: float, rating_b: float) -> float:
    """A 对 B 的期望得分（0~1）。"""
    return 1.0 / (1.0 + 10.0 ** ((rating_b - rating_a) / 400.0))


def ai_level_for_rating(rating: float) -> int:
    """把玩家天梯分映射到最接近的 AI 强度等级（用于久等没人时的 AI 兜底）。"""
    best_level = 1
    best_gap = float("inf")
    for level, ai_rating in AI_LEVEL_RATINGS.items():
        gap = abs(rating - ai_rating)
        if gap < best_gap:
            best_gap = gap
            best_level = level
    return best_level


def get_or_create_rating(db: Session, user_id: int) -> PlayerRating:
    row = db.query(PlayerRating).filter(PlayerRating.user_id == user_id).first()
    if row is None:
        row = PlayerRating(
            user_id=user_id,
            rating=INITIAL_RATING,
            games=0,
            wins=0,
            losses=0,
            draws=0,
            highest_rating=INITIAL_RATING,
        )
        db.add(row)
        db.flush()
    return row


def serialize_rating(row: PlayerRating) -> dict:
    games = int(row.games or 0)
    wins = int(row.wins or 0)
    rating = round(float(row.rating or INITIAL_RATING), 1)
    return {
        "user_id": row.user_id,
        "rating": rating,
        "tier": tier_of(rating),
        "games": games,
        "wins": wins,
        "losses": int(row.losses or 0),
        "draws": int(row.draws or 0),
        "win_rate": round(wins / games, 3) if games else 0.0,
        "highest_rating": round(float(row.highest_rating or INITIAL_RATING), 1),
        "updated_at": row.updated_at,
    }


def get_profile(db: Session, user_id: int) -> dict:
    row = get_or_create_rating(db, user_id)
    db.commit()
    db.refresh(row)
    return serialize_rating(row)


def _apply_pair_ratings(
    db: Session,
    user_a_id: int,
    user_b_id: int,
    score_a: float,
    score_b: float,
    rating_b_override: float | None = None,
    update_b_row: bool = True,
) -> dict:
    """核心 Elo 更新：A、B 各算期望得分与新分；只 flush 不 commit，交给调用方事务提交。"""
    row_a = get_or_create_rating(db, user_a_id)
    if update_b_row:
        row_b = get_or_create_rating(db, user_b_id)
    else:
        row_b = None

    rating_a_before = float(row_a.rating or INITIAL_RATING)
    rating_b_before = float(rating_b_override) if rating_b_override is not None else float(row_b.rating or INITIAL_RATING)

    exp_a = expected_score(rating_a_before, rating_b_before)
    exp_b = 1.0 - exp_a
    delta_a = k_factor(int(row_a.games or 0)) * (score_a - exp_a)

    new_a = max(100.0, rating_a_before + delta_a)
    row_a.rating = new_a
    row_a.games = int(row_a.games or 0) + 1
    if score_a > score_b:
        row_a.wins = int(row_a.wins or 0) + 1
    elif score_a < score_b:
        row_a.losses = int(row_a.losses or 0) + 1
    else:
        row_a.draws = int(row_a.draws or 0) + 1
    row_a.highest_rating = max(float(row_a.highest_rating or INITIAL_RATING), new_a)

    result = {
        "a": {
            "user_id": user_a_id,
            "before": round(rating_a_before, 1),
            "after": round(new_a, 1),
            "delta": round(new_a - rating_a_before, 1),
        }
    }

    if row_b is not None:
        delta_b = k_factor(int(row_b.games or 0)) * (score_b - exp_b)
        new_b = max(100.0, rating_b_before + delta_b)
        row_b.rating = new_b
        row_b.games = int(row_b.games or 0) + 1
        if score_b > score_a:
            row_b.wins = int(row_b.wins or 0) + 1
        elif score_b < score_a:
            row_b.losses = int(row_b.losses or 0) + 1
        else:
            row_b.draws = int(row_b.draws or 0) + 1
        row_b.highest_rating = max(float(row_b.highest_rating or INITIAL_RATING), new_b)
        result["b"] = {
            "user_id": user_b_id,
            "before": round(rating_b_before, 1),
            "after": round(new_b, 1),
            "delta": round(new_b - rating_b_before, 1),
        }
    db.flush()
    return result


def apply_duel_elo(db: Session, duel: Duel) -> dict | None:
    """对战结束时更新双方 Elo（含好友对战、匹配对战；弃权按 winner_id 判胜负）。"""
    if not duel.challenger_id or not duel.challenged_id:
        return None
    if duel.winner_id == duel.challenger_id:
        score_challenger = 1.0
    elif duel.winner_id == duel.challenged_id:
        score_challenger = 0.0
    elif duel.winner_id is None:
        # 平局（比分相同或未产生胜者）
        if (duel.challenger_score or 0) == (duel.challenged_score or 0):
            score_challenger = 0.5
        else:
            score_challenger = 1.0 if (duel.challenger_score or 0) > (duel.challenged_score or 0) else 0.0
    else:
        score_challenger = 1.0 if duel.winner_id == duel.challenger_id else 0.0
    result = _apply_pair_ratings(
        db,
        duel.challenger_id,
        duel.challenged_id,
        score_challenger,
        1.0 - score_challenger,
    )
    return {
        "challenger": result["a"],
        "challenged": result["b"],
    }


def apply_ai_battle_elo(db: Session, user_id: int, ai_level: int, winner: str | None) -> dict:
    """AI 对战结束也计入天梯：AI 按等级折算成一个固定 Elo 分，只改玩家自己的分。"""
    if winner == "user":
        score_user = 1.0
    elif winner == "ai":
        score_user = 0.0
    else:
        score_user = 0.5
    ai_rating = AI_LEVEL_RATINGS.get(int(ai_level or 1), 1200.0)
    result = _apply_pair_ratings(
        db,
        user_id,
        user_id,  # 不更新第二行，仅占位
        score_user,
        1.0 - score_user,
        rating_b_override=ai_rating,
        update_b_row=False,
    )
    change = result["a"]
    change["ai_level"] = int(ai_level or 1)
    change["ai_rating"] = ai_rating
    return change


# ------------------------------ 匹配队列 ------------------------------

@dataclass
class QueueEntry:
    user_id: int
    nickname: str
    rating: float
    source_mode: str = "official"
    levels: list[int] = field(default_factory=lambda: [1])
    book_ids: list[int] = field(default_factory=list)
    joined_at: float = field(default_factory=time.time)


_QUEUE: dict[int, QueueEntry] = {}
_RECENT_MATCHES: dict[int, dict] = {}
_LOCK = threading.RLock()


def _window_for(wait_seconds: float) -> float:
    return min(QUEUE_MAX_WINDOW, QUEUE_BASE_WINDOW + QUEUE_WINDOW_STEP * max(0.0, wait_seconds))


def _normalize_request(source_mode: str, levels: list[int] | None, book_ids: list[int] | None) -> tuple[str, list[int], list[int]]:
    mode = source_mode if source_mode in VALID_SOURCE_MODES else "official"
    lv = sorted({int(x) for x in (levels or []) if 1 <= int(x) <= 5})
    bids = sorted({int(x) for x in (book_ids or []) if int(x) > 0})
    if mode in ("official", "mixed") and not lv:
        lv = [1]
    if mode == "official":
        bids = []
    if mode in ("mistakes", "custom"):
        lv = []
    if mode == "custom" and not bids:
        mode, lv, bids = "official", [1], []
    return mode, lv, bids


def _sweep_locked(now: float) -> None:
    stale = [uid for uid, e in _QUEUE.items() if now - e.joined_at > QUEUE_STALE_SECONDS]
    for uid in stale:
        _QUEUE.pop(uid, None)
    expired = [uid for uid, m in _RECENT_MATCHES.items() if now - m.get("matched_ts", now) > RECENT_MATCH_TTL_SECONDS]
    for uid in expired:
        _RECENT_MATCHES.pop(uid, None)


def _find_candidate_locked(new_entry: QueueEntry, now: float) -> QueueEntry | None:
    best_entry = None
    best_cost = float("inf")
    for other in _QUEUE.values():
        if other.user_id == new_entry.user_id:
            continue
        wait_other = now - other.joined_at
        wait_new = now - new_entry.joined_at
        # 双方窗口取较大者（等待更久的一方容忍度更高），并受全局上限约束
        allowed = min(QUEUE_MAX_WINDOW, max(_window_for(wait_other), _window_for(wait_new)))
        diff = abs(new_entry.rating - other.rating)
        if diff > allowed:
            continue
        cost = diff
        if (other.source_mode or "official") != (new_entry.source_mode or "official"):
            cost += SOURCE_MISMATCH_PENALTY
        cost -= WAIT_PRIORITY_BONUS * min(wait_other, WAIT_PRIORITY_CAP)
        if cost < best_cost or (cost == best_cost and wait_other > (now - best_entry.joined_at if best_entry else 0)):
            best_cost = cost
            best_entry = other
    return best_entry


def _create_duel_rounds(db: Session, duel: Duel) -> int:
    def parse_csv(value: str | None, default: list[int] | None = None) -> list[int]:
        if not value:
            return default or []
        out = []
        for part in value.split(","):
            part = part.strip()
            if part.isdigit():
                out.append(int(part))
        return out or (default or [])

    mode = duel.source_mode or "official"
    levels = parse_csv(duel.official_levels, default=[1] if mode in ("official", "mixed") else [])
    book_ids = parse_csv(duel.book_ids)
    words = get_random_words_by_source(
        db,
        user_id=duel.challenger_id,
        count=DUEL_ROUNDS,
        levels=levels,
        source_mode=mode,
        book_ids=book_ids,
    )
    if not words:
        # 词库来源不可用（如错题本为空/词汇本被删）时兜底到官方词库
        duel.source_mode = "official"
        duel.official_levels = "1,2,3,4,5"
        duel.book_ids = ""
        words = get_random_words_by_source(
            db, user_id=duel.challenger_id, count=DUEL_ROUNDS, levels=[1, 2, 3, 4, 5],
            source_mode="official", book_ids=[],
        )
    for index, word in enumerate(words, 1):
        db.add(DuelRound(
            duel_id=duel.id,
            word_id=word.id,
            round_number=index,
            time_limit=DUEL_TIME_LIMIT,
        ))
    db.flush()
    return len(words)


def _create_match_locked(db: Session, entry_a: QueueEntry, entry_b: QueueEntry, now: float) -> dict:
    # 入队更早的人当 challenger，题目按 TA 选的词库来源出
    if entry_a.joined_at <= entry_b.joined_at:
        older, newer = entry_a, entry_b
    else:
        older, newer = entry_b, entry_a

    mode, levels, book_ids = _normalize_request(older.source_mode, older.levels, older.book_ids)
    duel = Duel(
        challenger_id=older.user_id,
        challenged_id=newer.user_id,
        status=DuelStatus.ACCEPTED,
        source_mode=mode,
        official_levels=",".join(str(x) for x in levels),
        book_ids=",".join(str(x) for x in book_ids) or None,
        challenger_score=0,
        challenged_score=0,
    )
    db.add(duel)
    db.flush()
    rounds_count = _create_duel_rounds(db, duel)
    db.commit()
    db.refresh(duel)

    _QUEUE.pop(entry_a.user_id, None)
    _QUEUE.pop(entry_b.user_id, None)

    common = {
        "duel_id": duel.id,
        "source_mode": duel.source_mode,
        "rounds": rounds_count,
        "challenger_id": duel.challenger_id,
        "challenged_id": duel.challenged_id,
        "rating_diff": round(abs(entry_a.rating - entry_b.rating), 1),
        "matched_ts": now,
    }
    _RECENT_MATCHES[older.user_id] = {
        "duel_id": duel.id,
        "opponent": {"id": newer.user_id, "nickname": newer.nickname, "rating": round(newer.rating, 1), "tier": tier_of(newer.rating)},
        "my_rating": round(older.rating, 1),
        "opponent_rating": round(newer.rating, 1),
        "rating_diff": round(abs(older.rating - newer.rating), 1),
        "source_mode": duel.source_mode,
        "rounds": rounds_count,
        "matched_at": now,
        "matched_ts": now,
    }
    _RECENT_MATCHES[newer.user_id] = {
        "duel_id": duel.id,
        "opponent": {"id": older.user_id, "nickname": older.nickname, "rating": round(older.rating, 1), "tier": tier_of(older.rating)},
        "my_rating": round(newer.rating, 1),
        "opponent_rating": round(older.rating, 1),
        "rating_diff": round(abs(older.rating - newer.rating), 1),
        "source_mode": duel.source_mode,
        "rounds": rounds_count,
        "matched_at": now,
        "matched_ts": now,
    }

    ws_manager.emit_to_users([older.user_id, newer.user_id], {
        "type": "match_found",
        "data": common,
    })
    return _RECENT_MATCHES[entry_a.user_id]


def _pair_waiting_locked(db: Session, now: float) -> None:
    """让队列里已经互相满足窗口条件的老玩家也能配对。

    原实现只在「新玩家入队」时触发一次匹配：如果 A、B 先后入队时窗口还不够大，
    之后双方等待时间变长、窗口扩大了也不会自动碰面。这里在入队和每次状态轮询时
    都按入队先后扫描队列，把当前窗口内最合适的两人配成一场，等待越久越优先。
    """
    while True:
        waiting = sorted(_QUEUE.values(), key=lambda e: e.joined_at)
        paired = False
        for entry in waiting:
            if entry.user_id not in _QUEUE:
                continue
            opponent = _find_candidate_locked(entry, now)
            if opponent is not None:
                _create_match_locked(db, entry, opponent, now)
                paired = True
                break
        if not paired:
            return


def _status_locked(db: Session, user_id: int, now: float) -> dict:
    recent = _RECENT_MATCHES.get(user_id)
    if recent:
        return {
            "status": "matched",
            "duel_id": recent["duel_id"],
            "opponent": recent["opponent"],
            "my_rating": recent["my_rating"],
            "opponent_rating": recent["opponent_rating"],
            "rating_diff": recent["rating_diff"],
            "source_mode": recent["source_mode"],
            "rounds": recent["rounds"],
            "matched": True,
        }
    entry = _QUEUE.get(user_id)
    if entry:
        elapsed = max(0.0, now - entry.joined_at)
        window = _window_for(elapsed)
        return {
            "status": "searching",
            "matched": False,
            "elapsed_seconds": round(elapsed, 1),
            "window": int(round(window)),
            "queue_size": len(_QUEUE),
            "my_rating": round(entry.rating, 1),
            "tier": tier_of(entry.rating),
            "source_mode": entry.source_mode,
            "ai_fallback_ready": elapsed >= AI_FALLBACK_SECONDS,
            "suggested_ai_level": ai_level_for_rating(entry.rating),
        }
    row = db.query(PlayerRating).filter(PlayerRating.user_id == user_id).first()
    rating = float(row.rating) if row else INITIAL_RATING
    return {
        "status": "idle",
        "matched": False,
        "my_rating": round(rating, 1),
        "tier": tier_of(rating),
    }


def enqueue(db: Session, user: User, source_mode: str = "official",
            levels: list[int] | None = None, book_ids: list[int] | None = None) -> dict:
    mode, lv, bids = _normalize_request(source_mode, levels, book_ids)
    row = get_or_create_rating(db, user.id)
    db.commit()
    db.refresh(row)

    with _LOCK:
        now = time.time()
        _sweep_locked(now)
        if user.id in _RECENT_MATCHES:
            return _status_locked(db, user.id, now)
        entry = QueueEntry(
            user_id=user.id,
            nickname=user.nickname,
            rating=float(row.rating or INITIAL_RATING),
            source_mode=mode,
            levels=lv,
            book_ids=bids,
            joined_at=now,
        )
        _QUEUE[user.id] = entry
        opponent = _find_candidate_locked(entry, now)
        if opponent is not None:
            _create_match_locked(db, entry, opponent, now)
        _pair_waiting_locked(db, now)
        return _status_locked(db, user.id, now)


def get_status(db: Session, user_id: int) -> dict:
    with _LOCK:
        now = time.time()
        _sweep_locked(now)
        _pair_waiting_locked(db, now)
        return _status_locked(db, user_id, now)


def cancel(user_id: int) -> dict:
    with _LOCK:
        _QUEUE.pop(user_id, None)
        _RECENT_MATCHES.pop(user_id, None)
    return {"status": "idle", "matched": False}


def queue_snapshot() -> list[dict]:
    """调试/测试用：当前队列快照。"""
    with _LOCK:
        return [
            {
                "user_id": e.user_id,
                "nickname": e.nickname,
                "rating": round(e.rating, 1),
                "source_mode": e.source_mode,
                "waited_seconds": round(time.time() - e.joined_at, 1),
            }
            for e in _QUEUE.values()
        ]