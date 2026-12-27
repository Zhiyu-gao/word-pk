"""Regression tests for server-authoritative scoring and exactly-once settlement."""
import sqlite3
from concurrent.futures import ThreadPoolExecutor

from conftest import DB_PATH, call, is_ok


def _ensure_friendship(accounts):
    user = accounts["user_token"]
    admin = accounts["admin_token"]
    r, body = call("POST", "/friend/add", user, params={"friend_id": accounts["admin_id"]})
    if is_ok((r, body)):
        request_id = body["data"]["request_id"]
        r, body = call("POST", f"/friend/accept/{request_id}", admin)
        assert is_ok((r, body)), body
    else:
        r, listed = call("GET", "/friend/list", user)
        assert is_ok((r, listed)), listed
        assert any(item["id"] == accounts["admin_id"] for item in listed["data"])


def _start_duel(accounts):
    _ensure_friendship(accounts)
    r, body = call(
        "POST",
        f"/duel/challenge/{accounts['admin_id']}",
        accounts["user_token"],
        json={"source_mode": "official", "official_levels": [1]},
    )
    assert is_ok((r, body)), body
    duel_id = body["data"].get("id", body["data"].get("duel_id"))
    r, body = call("POST", f"/duel/accept/{duel_id}", accounts["admin_token"])
    assert is_ok((r, body)), body
    r, body = call("POST", f"/duel/start/{duel_id}", accounts["user_token"])
    assert is_ok((r, body)), body
    assert all("meaning" not in item for item in body["data"]["rounds"]), "correct answers leaked before submission"
    return duel_id, body["data"]["rounds"]


def _meaning(word_id):
    conn = sqlite3.connect(DB_PATH)
    try:
        return conn.execute("SELECT meaning FROM words WHERE id=?", (word_id,)).fetchone()[0]
    finally:
        conn.close()


def _answer(token, duel_id, round_item):
    return call(
        "POST",
        f"/duel/answer/{duel_id}",
        token,
        json={
            "round_number": round_item["round_number"],
            "answer": _meaning(round_item["word_id"]),
            # Deliberately forged: the server must ignore this and use its own clock.
            "time_left": 999,
        },
    )


def _games(token):
    r, body = call("GET", "/match/profile", token)
    assert is_ok((r, body)), body
    return body["data"]["games"]


def test_duel_duplicate_answers_and_final_settlement_are_atomic(accounts):
    duel_id, rounds = _start_duel(accounts)
    user = accounts["user_token"]
    admin = accounts["admin_token"]

    # Double-click/retry: exactly one request may claim the answer.
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: _answer(user, duel_id, rounds[0]), range(2)))
    codes = sorted(r.status_code for r, _ in responses)
    assert codes == [200, 409], [(r.status_code, b) for r, b in responses]
    success = next(body for r, body in responses if r.status_code == 200)
    assert success["data"]["is_correct"] is True
    assert 10 <= success["data"]["score"] <= 23
    assert 0 <= success["data"]["time_bonus"] <= 13

    r, body = _answer(admin, duel_id, rounds[0])
    assert is_ok((r, body)), body
    r, state = call("GET", f"/duel/status/{duel_id}", user)
    assert state["data"]["challenger"]["score"] == success["data"]["score"], "duplicate answer changed the score"

    # Finish rounds 2-9, then submit the last round concurrently from both sides.
    for round_item in rounds[1:-1]:
        for token in (user, admin):
            r, body = _answer(token, duel_id, round_item)
            assert is_ok((r, body)), body

    before = (_games(user), _games(admin))
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(_answer, token, duel_id, rounds[-1]) for token in (user, admin)]
        final_responses = [future.result() for future in futures]
    assert all(is_ok(response) for response in final_responses), final_responses

    r, state = call("GET", f"/duel/status/{duel_id}", user)
    assert state["data"]["status"] == "completed", state
    assert state["data"]["challenger"]["score"] <= 230
    assert state["data"]["challenged"]["score"] <= 230
    after = (_games(user), _games(admin))
    assert after == (before[0] + 1, before[1] + 1), (before, after)

    # Retrying after completion must not add another game or Elo record.
    for token in (user, admin):
        r, _ = _answer(token, duel_id, rounds[-1])
        assert r.status_code in (404, 409)
    assert (_games(user), _games(admin)) == after
