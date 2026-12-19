from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt

from src.config import config
from tests.api.conftest import auth_headers, register_user


def test_register_returns_tokens_and_public_user(db_client):
    body = register_user(db_client)

    assert body["user"]["email"] == "amina@example.com"
    assert body["user"]["name"] == "Amina"
    assert "password" not in body["user"]
    assert "password_hash" not in body["user"]
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["token_type"] == "bearer"


def test_register_rejects_duplicate_email(db_client):
    register_user(db_client)

    response = db_client.post(
        "/auth/register",
        json={"name": "Amina 2", "email": "AMINA@example.com", "password": "password123"},
    )

    assert response.status_code == 409


def test_register_rejects_invalid_payload(db_client):
    response = db_client.post(
        "/auth/register",
        json={"name": "A", "email": "pas-un-email", "password": "123"},
    )
    assert response.status_code == 422


def test_login_ok_and_wrong_password(db_client):
    register_user(db_client)

    bad = db_client.post(
        "/auth/login",
        json={"email": "amina@example.com", "password": "mauvais-mot-de-passe"},
    )
    assert bad.status_code == 401

    ok = db_client.post(
        "/auth/login",
        json={"email": "amina@example.com", "password": "password123"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["user"]["email"] == "amina@example.com"
    assert body["access_token"]
    assert body["refresh_token"]


def test_refresh_issues_new_tokens_and_rejects_access_token(db_client):
    tokens = register_user(db_client)

    refreshed = db_client.post(
        "/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refreshed.status_code == 200
    body = refreshed.json()
    assert body["access_token"]
    assert body["refresh_token"]

    wrong_type = db_client.post(
        "/auth/refresh",
        json={"refresh_token": tokens["access_token"]},
    )
    assert wrong_type.status_code == 401


def test_expired_token_is_rejected(db_client):
    user = register_user(db_client)["user"]
    expired = jwt.encode(
        {
            "sub": str(user["id"]),
            "type": "access",
            "exp": datetime.now(timezone.utc) - timedelta(seconds=10),
        },
        config.JWT_SECRET,
        algorithm="HS256",
    )

    response = db_client.get("/me", headers=auth_headers(expired))
    assert response.status_code == 401


def test_invalid_token_is_rejected(db_client):
    response = db_client.get("/me", headers=auth_headers("not-a-jwt"))
    assert response.status_code == 401
