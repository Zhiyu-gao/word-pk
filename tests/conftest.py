import os
import subprocess
import time
import uuid
from pathlib import Path

import pytest
import requests

BASE = os.environ.get("WORDPK_BASE_URL", "http://127.0.0.1:82").rstrip("/")
API = BASE + "/api"
TEST_PASS = "CiTest12345!"
ROOT = Path(__file__).resolve().parents[1]


def _load_env_file() -> dict[str, str]:
    values: dict[str, str] = {}
    env_path = ROOT / ".env"
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


_ENV = _load_env_file()


def _mysql_config() -> dict[str, str]:
    return {
        "container": os.environ.get("WORDPK_MYSQL_CONTAINER", "wp_mysql"),
        "user": os.environ.get("WORDPK_MYSQL_USER", _ENV.get("WP_MYSQL_USER", "wordpk")),
        "password": os.environ.get("WORDPK_MYSQL_PASSWORD", _ENV.get("WP_MYSQL_PASSWORD", "")),
        "database": os.environ.get("WORDPK_MYSQL_DATABASE", _ENV.get("WP_MYSQL_DATABASE", "word_pk")),
    }


def db_query(sql: str, timeout: int = 30) -> str:
    """Run SQL against the Word PK MySQL container and return tabular stdout."""
    cfg = _mysql_config()
    if not cfg["password"]:
        raise RuntimeError("WP_MYSQL_PASSWORD is not configured")
    cmd = [
        "docker",
        "exec",
        "-i",
        cfg["container"],
        "mysql",
        f"-u{cfg['user']}",
        f"-p{cfg['password']}",
        "--default-character-set=utf8mb4",
        "-N",
        "-B",
        cfg["database"],
    ]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, timeout=timeout)
    if proc.returncode != 0:
        raise RuntimeError(f"mysql command failed: {proc.stderr.strip()[:500]}")
    return proc.stdout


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


def set_role(user_id: int, role: str) -> None:
    if role not in ("ADMIN", "USER"):
        raise ValueError(f"unexpected role: {role}")
    db_query(f"UPDATE users SET role='{role}' WHERE id={int(user_id)};")


def cleanup_users(user_ids: list[int], marker_prefix: str = "") -> None:
    if os.environ.get("CI_SKIP_DB_CLEANUP") == "1" or not user_ids:
        return
    ids = ",".join(str(int(i)) for i in user_ids)
    statements = [
        "SET FOREIGN_KEY_CHECKS=0",
        f"DELETE FROM ai_battle_rounds WHERE battle_id IN (SELECT id FROM ai_battles WHERE user_id IN ({ids}))",
        f"DELETE FROM ai_battles WHERE user_id IN ({ids})",
        f"DELETE FROM ai_stage_run_rounds WHERE run_id IN (SELECT id FROM ai_stage_runs WHERE user_id IN ({ids}))",
        f"DELETE FROM ai_stage_runs WHERE user_id IN ({ids})",
        f"DELETE FROM ai_stage_progress WHERE user_id IN ({ids})",
        f"DELETE FROM duel_rounds WHERE duel_id IN (SELECT id FROM duels WHERE challenger_id IN ({ids}) OR challenged_id IN ({ids}))",
        f"DELETE FROM duels WHERE challenger_id IN ({ids}) OR challenged_id IN ({ids})",
        f"DELETE FROM chat_messages WHERE sender_id IN ({ids}) OR receiver_id IN ({ids})",
        f"DELETE FROM friend_relations WHERE user_id IN ({ids}) OR friend_id IN ({ids})",
        f"DELETE FROM board_messages WHERE user_id IN ({ids})",
        f"DELETE FROM user_mistakes WHERE user_id IN ({ids})",
        f"DELETE FROM user_word_progress WHERE user_id IN ({ids})",
        f"DELETE FROM vocab_book_words WHERE book_id IN (SELECT id FROM vocab_books WHERE user_id IN ({ids}))",
        f"DELETE FROM vocab_books WHERE user_id IN ({ids})",
        f"DELETE FROM check_ins WHERE user_id IN ({ids})",
        f"DELETE FROM reward_redemptions WHERE user_id IN ({ids})",
        f"DELETE FROM game_records WHERE user_id IN ({ids})",
        f"DELETE FROM login_logs WHERE user_id IN ({ids})",
        f"DELETE FROM player_ratings WHERE user_id IN ({ids})",
        f"DELETE FROM users WHERE id IN ({ids})",
    ]
    if marker_prefix:
        statements.append("DELETE FROM reward_prizes WHERE name LIKE 'CI_TEST%'")
        statements.append("DELETE FROM words WHERE word LIKE 'citestword%'")
    statements.append("SET FOREIGN_KEY_CHECKS=1")
    db_query(";\n".join(statements) + ";\n")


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
