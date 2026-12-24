import uuid

from conftest import call, is_ok


def test_single_game_start_and_answer(accounts):
    r, body = call("POST", "/game/start", accounts["user_token"], json={"mode": "single", "level": 1})
    assert is_ok((r, body)), body
    data = body["data"]
    assert data.get("game_id") and data.get("word")
    word = data["word"]
    r2, body2 = call(
        "POST",
        "/game/answer",
        accounts["user_token"],
        json={"game_id": data["game_id"], "word_id": word["id"], "selected_index": word["correct_index"]},
    )
    assert is_ok((r2, body2)), body2
    records_r, records = call("GET", "/game/records", accounts["user_token"])
    assert is_ok((records_r, records))


def test_vocab_book_flow_and_ownership(accounts, marker):
    user = accounts["user_token"]
    other = accounts["admin_token"]
    r, body = call("POST", "/vocab-books/", user, json={"name": f"CI_TEST_BOOK_{marker}", "description": "自动化测试词汇本"})
    assert is_ok((r, body)), body
    book_id = body["data"]["id"]
    word = f"citestword{uuid.uuid4().hex[:8]}"
    r, body = call(
        "POST",
        f"/vocab-books/{book_id}/words",
        user,
        json={"word": word, "meaning": f"{marker} 自定义词义", "example": f"{marker} example"},
    )
    assert is_ok((r, body)), body

    r, books = call("GET", "/vocab-books/", user)
    assert is_ok((r, books)) and any(b["id"] == book_id for b in books["data"])
    r, detail = call("GET", f"/vocab-books/{book_id}", user)
    assert is_ok((r, detail)) and any(w["word"] == word for w in detail["data"]["words"])

    # 其他用户不能读取或写入别人的词汇本
    r, _ = call("GET", f"/vocab-books/{book_id}", other)
    assert r.status_code == 404
    r, _ = call("POST", f"/vocab-books/{book_id}/words", other, json={"word": "x", "meaning": "x"})
    assert r.status_code == 404


def test_mistakes_crud(accounts, marker):
    user = accounts["user_token"]
    word = f"citestword{uuid.uuid4().hex[:8]}"
    r, body = call("POST", "/mistakes/", user, json={"word": word, "meaning": f"{marker} 错题词义"})
    assert is_ok((r, body)), body
    mistake = body["data"]["mistake"]
    mistake_id = mistake.get("id") or mistake.get("mistake_id")
    assert mistake_id

    r, listed = call("GET", "/mistakes/", user)
    assert is_ok((r, listed))
    assert any((x.get("id") or x.get("mistake_id")) == mistake_id for x in listed["data"].get("mistakes", listed["data"]) if isinstance(x, dict)) or word in str(listed)

    r, body = call("POST", f"/mistakes/{mistake_id}/master", user, json={"mastered": True})
    assert is_ok((r, body)), body
    r, body = call("DELETE", f"/mistakes/{mistake_id}", user)
    assert is_ok((r, body)), body
    r, _ = call("DELETE", f"/mistakes/{mistake_id}", user)
    assert r.status_code == 404


def test_check_in_flow(accounts):
    user = accounts["user_token"]
    r, status = call("GET", "/check-in/status", user)
    assert is_ok((r, status)) and status["data"]["checked_today"] is False
    r, body = call("POST", "/check-in/", user)
    assert is_ok((r, body)), body
    assert body["data"]["checked_today"] is True and body["data"]["reward_score"] > 0
    # 同日重复签到应失败
    r, _ = call("POST", "/check-in/", user)
    assert r.status_code == 400


def test_board_message_flow_and_permissions(accounts, marker):
    admin = accounts["admin_token"]
    user = accounts["user_token"]
    content = f"{marker} 留言板测试"
    r, body = call("POST", "/board/messages", user, json={"content": content})
    assert is_ok((r, body)), body
    msg_id = body["data"]["id"]
    r, public = call("GET", "/board/messages")
    assert is_ok((r, public)) and any(m["id"] == msg_id for m in public["data"]["messages"])

    r, _ = call("DELETE", f"/board/messages/{msg_id}", user)
    assert r.status_code == 403
    r, body = call("DELETE", f"/board/messages/{msg_id}", admin)
    assert is_ok((r, body)), body


def test_friend_chat_duel_flow(accounts, marker):
    admin = accounts["admin_token"]
    user = accounts["user_token"]
    admin_id = accounts["admin_id"]
    user_id = accounts["user_id"]

    r, body = call("POST", "/friend/add", user, params={"friend_id": admin_id})
    assert is_ok((r, body)), body
    request_id = body["data"]["request_id"]

    r, reqs = call("GET", "/friend/requests", admin)
    assert is_ok((r, reqs)) and any(x["id"] == request_id for x in reqs["data"])
    r, body = call("POST", f"/friend/accept/{request_id}", admin)
    assert is_ok((r, body)), body

    r, friends = call("GET", "/friend/list", user)
    assert is_ok((r, friends)) and any(f["id"] == admin_id for f in friends["data"])

    # 聊天
    r, body = call("POST", "/chat/send", user, params={"receiver_id": admin_id, "content": f"{marker} 私聊"})
    assert is_ok((r, body)), body
    r, history = call("GET", "/chat/history", admin, params={"friend_id": user_id})
    assert is_ok((r, history)) and any(marker in m["content"] for m in history["data"])
    r, convs = call("GET", "/chat/conversations", admin)
    assert is_ok((r, convs))

    # 好友对战：挑战 -> 接受 -> 开始 -> 状态 -> 认输
    r, body = call(
        "POST",
        f"/duel/challenge/{admin_id}",
        user,
        json={"source_mode": "official", "official_levels": [1]},
    )
    assert is_ok((r, body)), body
    duel_id = body["data"]["id"] if "id" in body["data"] else body["data"]["duel_id"]
    r, pending = call("GET", "/duel/pending", admin)
    assert is_ok((r, pending))

    r, body = call("POST", f"/duel/accept/{duel_id}", admin)
    assert is_ok((r, body)), body
    r, body = call("POST", f"/duel/start/{duel_id}", user)
    assert is_ok((r, body)), body
    r, status = call("GET", f"/duel/status/{duel_id}", user)
    assert is_ok((r, status)) and status["data"]["status"] == "in_progress"

    r, body = call("POST", f"/duel/forfeit/{duel_id}", user)
    assert is_ok((r, body)), body
    r, status = call("GET", f"/duel/status/{duel_id}", user)
    assert is_ok((r, status)) and status["data"]["status"] == "completed"


def test_matchmaking_queue_flow(accounts):
    user = accounts["user_token"]
    r, profile = call("GET", "/match/profile", user)
    assert is_ok((r, profile)) and "rating" in profile["data"]

    r, body = call("POST", "/match/queue", user, json={"source_mode": "official", "official_levels": [1]})
    assert is_ok((r, body)), body
    r, status = call("GET", "/match/status", user)
    assert is_ok((r, status)) and status["data"].get("status") in ("searching", "matched")
    r, body = call("POST", "/match/cancel", user)
    assert is_ok((r, body)), body


def test_ai_battle_and_stage_list(accounts):
    user = accounts["user_token"]
    r, body = call("GET", "/ai/challenge/stages", user)
    assert is_ok((r, body)), body
    stages = body["data"].get("stages") if isinstance(body["data"], dict) else body["data"]
    assert isinstance(stages, list) and len(stages) > 0, body

    r, body = call(
        "POST",
        "/ai/battle/start",
        user,
        json={"ai_level": 1, "source_mode": "official", "official_levels": [1]},
    )
    assert is_ok((r, body)), body
    battle_id = body["data"]["battle_id"]
    r, active = call("GET", "/ai/battle/active", user)
    assert is_ok((r, active))
    r, detail = call("GET", f"/ai/battle/{battle_id}", user)
    assert is_ok((r, detail)) and detail["data"]["status"] == "in_progress"
    r, history = call("GET", "/ai/battle/history", user)
    assert is_ok((r, history))


def test_rewards_prizes_and_admin_prize_crud(accounts):
    admin = accounts["admin_token"]
    user = accounts["user_token"]
    r, body = call("GET", "/rewards/prizes", user)
    assert is_ok((r, body)) and "prizes" in body["data"] and "total_score" in body["data"]
    r, body = call("GET", "/rewards/history", user)
    assert is_ok((r, body)) and isinstance(body["data"], list)

    name = f"CI_TEST_PRIZE_{uuid.uuid4().hex[:6]}"
    r, body = call(
        "POST",
        "/rewards/admin/prizes",
        admin,
        json={"name": name, "cost_points": "10", "description": "自动化测试奖品"},
    )
    assert is_ok((r, body)), body
    prize_id = body["data"]["id"]
    r, body = call(
        "PUT",
        f"/rewards/admin/prizes/{prize_id}/status",
        admin,
        json={"is_active": False},
    )
    assert is_ok((r, body)), body

    # 普通用户不能调用管理员奖品接口
    r, _ = call("POST", "/rewards/admin/prizes", user, json={"name": "x", "cost_points": "1", "description": "x"})
    assert r.status_code == 403