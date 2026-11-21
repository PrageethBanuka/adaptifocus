"""HTTP and WebSocket behaviour of the API, against a temporary SQLite database."""

import itertools

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import api.auth
import api.routes.auth
from main import app

_ids = itertools.count()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs the lifespan: settings check + table creation
        yield c


def signup(client) -> str:
    """Create a consenting user through dev signup and return its bearer token."""
    n = next(_ids)
    res = client.post("/auth/dev-signup", json={"email": f"user{n}@test.local", "username": f"User {n}"})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_app_starts_and_reports_health(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/").json()["version"] == "2.1.0"


@pytest.mark.parametrize(("method", "path"), [("post", "/classify"), ("post", "/events/batch"), ("get", "/events/")])
def test_endpoints_require_a_token(client, method, path):
    res = client.request(method, path, json=[] if path == "/events/batch" else {})
    assert res.status_code == 401


def test_classify_for_a_consenting_user(client):
    res = client.post(
        "/classify",
        headers=auth(signup(client)),
        json={"url": "https://www.youtube.com/watch", "domain": "youtube.com", "title": "MIT Linear Algebra Lecture 1"},
    )
    assert res.status_code == 200
    assert res.json()["classification"] == "study"


def test_ingest_strips_query_and_ignores_foreign_sessions(client):
    owner, other = signup(client), signup(client)
    session_id = client.post("/sessions/start", headers=auth(owner), json={"study_topic": "graphs"}).json()["id"]

    res = client.post(
        "/events/batch",
        headers=auth(other),
        json=[{
            "url": "https://www.youtube.com/watch?v=abc#t=10",
            "title": "Graph algorithms",
            "duration_seconds": 42,
            "session_id": session_id,
        }],
    )
    assert res.json() == {"status": "ok", "count": 1}

    [event] = client.get("/events/", headers=auth(other)).json()
    assert event["url"] == "https://www.youtube.com/watch"
    assert event["session_id"] is None


def test_intervention_response_values_are_validated(client):
    res = client.post("/interventions/1/response?response=ignored", headers=auth(signup(client)))
    assert res.status_code == 422


def test_dev_login_disabled_outside_dev_mode(client, monkeypatch):
    monkeypatch.setattr(api.routes.auth, "DEV_MODE", False)
    res = client.post("/auth/dev-login", json={"email": "user0@test.local", "username": "x"})
    assert res.status_code == 403


def test_admin_routes_disabled_without_key(client):
    assert client.get("/admin/overview").status_code == 503
    assert client.post("/ml/retrain").status_code == 503


def test_admin_routes_require_the_right_key(client, monkeypatch):
    monkeypatch.setattr(api.auth, "ADMIN_KEY", "s3cret-admin-key")
    assert client.get("/admin/overview", headers={"X-Admin-Key": "wrong"}).status_code == 403
    assert client.get("/admin/overview", headers={"X-Admin-Key": "s3cret-admin-key"}).status_code == 200


def test_websocket_authenticates_with_first_message(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": signup(client)})
        assert ws.receive_json() == {"type": "auth_ok"}
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"


def test_websocket_rejects_missing_auth(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "ping"})
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    assert closed.value.code == 4003


def test_delete_my_data_removes_the_account(client):
    token = signup(client)
    assert client.delete("/auth/data", headers=auth(token)).status_code == 200
    assert client.get("/auth/me", headers=auth(token)).status_code == 401
