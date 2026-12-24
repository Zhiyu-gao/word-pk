import os
import sqlite3
import time
import uuid

import pytest
import requests

BASE = os.environ.get("WORDPK_BASE_URL", "http://127.0.0.1:82").rstrip("/")
API = BASE + "/api"
DB_PATH = os.environ.get("WORDPK_DB_PATH", "/data/projects/word-pk/backend/word_pk.db")
TEST_PASS = "CiTest12345!"


def wait_http(url: str, timeout: int = 40) -> None:
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        try:
            r = requests.get(url, timeout=3)
            if r.status_code < 500:
                return
            last = f"HTTP {r.status_code}"
        except Exception as exc:  # pragma: no cover
            last = repr(exc)
        time.sleep(1)
    raise RuntimeError(f"service not ready: {url} ({last})")


def headers(token=None):
    return {"Authorization": f"Bearer {token}"} if token else {}


def call(method: str, path: str, token=None, timeout: int = 20, **kwargs):
    r = requests.request(method, f"{API}{path}", headers=headers(token), timeout=timeout, **kwargs)
    try:
        body = r.json()
    except Exception:
        body = {"_raw": r.text[:300]}
    return r, body


def is_ok(resp) -> bool:
    r, body = resp
    return r.status_code < 400 and isinstance(body, dict) and body.get("success") is True


def db_exec(sql: str, params: tuple = ()) -> None:
    if os.environ.get("CI_SKIP_DB_CLEANUP") == "1":
        return
    try:
        conn = sqlite3.connect(DB_PATH, timeout=10)
        conn.execute(sql, params)
        conn.commit()
        conn.close()
    except Exception:
        pass


def set_role(user_id: int, role: str) -> None:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute("UPDATE users SET role=? WHERE id=?", (role, user_id))
    conn.commit()
    conn.close()


def cleanup_users(user_ids: list[int], marker_prefix: str = "") -> None:
    if os.environ.get("CI_SKIP_DB_CLEANUP") == "1" or not user_ids:
        return
    ids = ",".join(str(int(i)) for i in user_ids)
    sql = f"""
DELETE FROM ai_battle_rounds WHERE battle_id IN (SELECT id FROM ai_battles WHERE user_id IN ({ids}));
DELETE FROM ai_battles WHERE user_id IN ({ids});
DELETE FROM ai_stage_run_rounds WHERE run_id IN (SELECT id FROM ai_stage_runs WHERE user_id IN ({ids}));
DELETE FROM ai_stage_runs WHERE user_id IN ({ids});
DELETE FROM ai_stage_progress WHERE user_id IN ({ids});
DELETE FROM duel_rounds WHERE duel_id IN (SELECT id FROM duels WHERE challenger_id IN ({ids}) OR challenged_id IN ({ids}));
DELETE FROM duels WHERE challenger_id IN ({ids}) OR challenged_id IN ({ids});
DELETE FROM chat_messages WHERE sender_id IN ({ids}) OR receiver_id IN ({ids});
DELETE FROM friend_relations WHERE user_id IN ({ids}) OR friend_id IN ({ids});
DELETE FROM board_messages WHERE user_id IN ({ids});
DELETE FROM user_mistakes WHERE user_id IN ({ids});
DELETE FROM user_word_progress WHERE user_id IN ({ids});
DELETE FROM vocab_book_words WHERE book_id IN (SELECT id FROM vocab_books WHERE user_id IN ({ids}));
DELETE FROM vocab_books WHERE user_id IN ({ids});
DELETE FROM check_ins WHERE user_id IN ({ids});
DELETE FROM reward_redemptions WHERE user_id IN ({ids});
DELETE FROM game_records WHERE user_id IN ({ids});
DELETE FROM login_logs WHERE user_id IN ({ids});
DELETE FROM player_ratings WHERE user_id IN ({ids});
DELETE FROM users WHERE id IN ({ids});
"""
    if marker_prefix:
        sql += "DELETE FROM reward_prizes WHERE name LIKE 'CI_TEST%';\n"
        sql += "DELETE FROM words WHERE word LIKE 'citestword%';\n"
    conn = sqlite3.connect(DB_PATH, timeout=10)
    try:
        conn.executescript(sql)
        conn.commit()
    finally:
        conn.close()


def register_and_login(nickname: str) -> tuple[int, str]:
    email = f"{nickname}@citest.dev"
    r = requests.post(
        f"{API}/auth/register",
        json={"nickname": nickname, "password": TEST_PASS, "email": email},
        timeout=10,
    )
    assert r.status_code < 400, f"register failed: {r.status_code} {r.text[:200]}"
    body = r.json()
    assert body.get("success") is True, body
    uid = body["data"]["user"]["id"]
    r = requests.post(f"{API}/auth/login", json={"account": nickname, "password": TEST_PASS}, timeout=10)
    assert r.status_code < 400, f"login failed: {r.status_code} {r.text[:200]}"
    token = r.json()["data"]["access_token"]
    return uid, token


@pytest.fixture(scope="session", autouse=True)
def _wait_services():
    wait_http(f"{API}/health", timeout=40)
    wait_http(BASE + "/", timeout=20)


@pytest.fixture(scope="session")
def accounts():
    prefix = f"ci_{uuid.uuid4().hex[:6]}_"
    u1_nick = prefix + "a"
    u2_nick = prefix + "b"
    created = {"prefix": prefix}
    try:
        u1_id, u1_token = register_and_login(u1_nick)
        u2_id, u2_token = register_and_login(u2_nick)
        set_role(u1_id, "ADMIN")
        # re-login so any token-stored role is refreshed as well
        r = requests.post(f"{API}/auth/login", json={"account": u1_nick, "password": TEST_PASS}, timeout=10)
        u1_token = r.json()["data"]["access_token"]
        created.update(
            {
                "admin_id": u1_id,
                "admin_token": u1_token,
                "admin_nick": u1_nick,
                "user_id": u2_id,
                "user_token": u2_token,
                "user_nick": u2_nick,
                "all_ids": [u1_id, u2_id],
            }
        )
        yield created
    finally:
        cleanup_users(created.get("all_ids", []), prefix)


@pytest.fixture()
def marker():
    return f"CI_TEST_{uuid.uuid4().hex[:10]}"