from __future__ import annotations

from tests.api.conftest import auth_headers, register_user


def test_me_requires_authentication(db_client):
    response = db_client.get("/me")
    assert response.status_code == 401


def test_me_returns_profile_and_real_stats(db_client):
    body = register_user(db_client)
    response = db_client.get("/me", headers=auth_headers(body["access_token"]))

    assert response.status_code == 200
    data = response.json()
    assert data["user"]["email"] == "amina@example.com"
    assert data["user"]["name"] == "Amina"
    assert data["stats"] == {
        "trips": 0,
        "favorites": 0,
        "itineraries": 0,
        "landmarks_identified": 0,
    }


def test_patch_me_updates_name_and_language(db_client):
    body = register_user(db_client)
    response = db_client.patch(
        "/me",
        headers=auth_headers(body["access_token"]),
        json={"name": "Amina Benali", "language": "ar"},
    )

    assert response.status_code == 200
    user = response.json()["user"]
    assert user["name"] == "Amina Benali"
    assert user["language"] == "ar"


def test_patch_me_rejects_unknown_language(db_client):
    body = register_user(db_client)
    response = db_client.patch(
        "/me",
        headers=auth_headers(body["access_token"]),
        json={"language": "de"},
    )
    assert response.status_code == 422
