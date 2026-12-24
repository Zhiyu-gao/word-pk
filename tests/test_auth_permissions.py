import requests

from conftest import API, BASE, call, is_ok


def test_health_and_public_endpoints():
    for path in ["/api/health", "/api/board/messages", "/api/ai/status", "/api/match/leaderboard"]:
        r = requests.get(BASE + path, timeout=20)
        assert r.status_code == 200, f"{path} {r.status_code} {r.text[:200]}"
        body = r.json()
        if path == "/api/health":
            assert body.get("status") in ("ok", "healthy", "up") or body.get("success") is True or "ok" in str(body).lower()
        else:
            assert body.get("success") is True


def test_admin_permission_matrix(accounts):
    admin = accounts["admin_token"]
    user = accounts["user_token"]
    admin_paths = ["/admin/users", "/admin/login-logs", "/rewards/admin/prizes"]
    for path in admin_paths:
        r = requests.get(f"{API}{path}", timeout=10)
        assert r.status_code == 401, f"{path} unauth expected 401 got {r.status_code}"
        r = requests.get(f"{API}{path}", headers={"Authorization": f"Bearer {user}"}, timeout=10)
        assert r.status_code == 403, f"{path} user expected 403 got {r.status_code}"
        r, body = call("GET", path, admin)
        assert is_ok((r, body)), f"{path} admin failed: {body}"


def test_protected_user_endpoints_require_login():
    protected = [
        "/auth/me",
        "/game/records",
        "/vocab-books/",
        "/mistakes/",
        "/check-in/status",
        "/friend/list",
        "/chat/unread",
        "/match/profile",
        "/ai/battle/history",
        "/rewards/history",
    ]
    for path in protected:
        r = requests.get(f"{API}{path}", timeout=10)
        assert r.status_code == 401, f"{path} expected 401 got {r.status_code}"


def test_wrong_password_and_role_validation(accounts):
    r = requests.post(f"{API}/auth/login", json={"account": accounts["user_nick"], "password": "wrong-pass"}, timeout=10)
    assert r.status_code in (400, 401, 403)
    r, body = call("PUT", f"/admin/users/{accounts['user_id']}/role", accounts["admin_token"], params={"role": "superuser"})
    assert r.status_code == 400, body
    r, body = call("PUT", "/admin/users/99999999/role", accounts["admin_token"], params={"role": "user"})
    assert r.status_code == 404, body


def test_admin_user_list_contains_test_accounts(accounts):
    r, body = call("GET", "/admin/users?limit=100", accounts["admin_token"])
    assert is_ok((r, body))
    ids = [u["id"] for u in body["data"]["users"]]
    assert accounts["admin_id"] in ids
    assert accounts["user_id"] in ids
    assert body["data"]["admin_total"] >= 1

def test_ai_status_reports_real_engine():
    body = requests.get(BASE + "/api/ai/status", timeout=15).json()
    assert body.get("success") is True
    data = body.get("data") or {}
    base_url = (data.get("base_url") or "").lower()
    engine = data.get("engine") or ""
    assert data.get("online") is True, f"local AI service should be online: {data}"
    assert isinstance(data.get("models"), list) and data["models"]
    if ":11434" in base_url or "ollama" in base_url:
        assert "Ollama" in engine and "MLX" not in engine, f"wrong engine label: {engine}"
