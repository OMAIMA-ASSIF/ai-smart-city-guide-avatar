from __future__ import annotations

from tests.api.conftest import auth_headers, register_user


SAMPLE = {
    "title": "Marrakech 2 jours",
    "preferences": {"city_ids": ["marrakech"], "days": 2, "language": "fr"},
    "itinerary": {"itinerary_id": "test-1", "days": []},
}


def test_itineraries_require_authentication(db_client):
    assert db_client.get("/itineraries").status_code == 401
    assert db_client.post("/itineraries", json=SAMPLE).status_code == 401


def test_save_list_delete_itinerary(db_client):
    body = register_user(db_client)
    headers = auth_headers(body["access_token"])

    created = db_client.post("/itineraries", headers=headers, json=SAMPLE)
    assert created.status_code == 201
    saved = created.json()
    assert saved["title"] == "Marrakech 2 jours"
    assert saved["preferences"]["city_ids"] == ["marrakech"]
    assert saved["itinerary"]["itinerary_id"] == "test-1"

    listed = db_client.get("/itineraries", headers=headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [saved["id"]]

    me = db_client.get("/me", headers=headers)
    assert me.json()["stats"]["itineraries"] == 1

    deleted = db_client.delete(f"/itineraries/{saved['id']}", headers=headers)
    assert deleted.status_code == 204
    assert db_client.get("/itineraries", headers=headers).json() == []


def test_user_cannot_delete_other_users_itinerary(db_client):
    owner = register_user(db_client, email="owner@example.com", name="Owner")
    other = register_user(db_client, email="other@example.com", name="Other")

    saved = db_client.post(
        "/itineraries",
        headers=auth_headers(owner["access_token"]),
        json=SAMPLE,
    ).json()

    response = db_client.delete(
        f"/itineraries/{saved['id']}",
        headers=auth_headers(other["access_token"]),
    )
    assert response.status_code == 404
    assert len(db_client.get("/itineraries", headers=auth_headers(owner["access_token"])).json()) == 1
