"""Limitation de debit : /auth et /api/landmark/identify renvoient 429 au-dela du quota."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from src.api import landmark
from src.config import config
from src.security.rate_limit import SlidingWindowRateLimiter


def test_auth_rate_limit_returns_429_with_retry_after(db_client, monkeypatch):
    monkeypatch.setattr(config, "AUTH_RATE_LIMIT", 2)
    monkeypatch.setattr(config, "RATE_LIMIT_WINDOW_SECONDS", 60)

    payload = {"email": "amina@example.com", "password": "mauvais"}
    first = db_client.post("/auth/login", json=payload)
    second = db_client.post("/auth/login", json=payload)
    third = db_client.post("/auth/login", json=payload)

    assert first.status_code == 401
    assert second.status_code == 401
    assert third.status_code == 429
    assert int(third.headers["Retry-After"]) >= 1


def test_landmark_identify_rate_limit_returns_429(monkeypatch):
    monkeypatch.setattr(config, "LANDMARK_RATE_LIMIT", 2)
    monkeypatch.setattr(config, "RATE_LIMIT_WINDOW_SECONDS", 60)
    monkeypatch.setenv("MOCK_MODULES", "")

    app = FastAPI()
    app.include_router(landmark.router)
    client = TestClient(app)

    # Sans recognizer ni mock, le handler repond 501 ; la dependance de debit compte quand meme.
    assert client.post("/api/landmark/identify").status_code == 501
    assert client.post("/api/landmark/identify").status_code == 501
    blocked = client.post("/api/landmark/identify")
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_sliding_window_frees_slots_after_window():
    now = [100.0]
    limiter = SlidingWindowRateLimiter(clock=lambda: now[0])

    assert limiter.check("auth:1.2.3.4", 2, 10) == (True, 0.0)
    assert limiter.check("auth:1.2.3.4", 2, 10) == (True, 0.0)
    allowed, retry_after = limiter.check("auth:1.2.3.4", 2, 10)
    assert allowed is False
    assert round(retry_after, 3) == 10.0

    now[0] += 10.0
    assert limiter.check("auth:1.2.3.4", 2, 10) == (True, 0.0)


def test_sliding_window_is_isolated_per_key_and_scope():
    now = [0.0]
    limiter = SlidingWindowRateLimiter(clock=lambda: now[0])

    assert limiter.check("auth:ip-a", 1, 60)[0] is True
    assert limiter.check("auth:ip-a", 1, 60)[0] is False
    assert limiter.check("auth:ip-b", 1, 60)[0] is True
    assert limiter.check("landmark:ip-a", 1, 60)[0] is True


def test_rate_limit_helpers_use_forwarded_ip():
    from src.security.rate_limit import client_key

    app = FastAPI()

    @app.get("/ip")
    def ip(request: Request):
        return {"ip": client_key(request)}

    client = TestClient(app)
    response = client.get("/ip", headers={"X-Forwarded-For": "203.0.113.5, 10.0.0.1"})
    assert response.json()["ip"] == "203.0.113.5"
