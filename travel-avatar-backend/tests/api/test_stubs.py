import pytest


@pytest.fixture(autouse=True)
def configure_mock_modules(monkeypatch):
    monkeypatch.setenv(
        "MOCK_MODULES",
        "landmark,knowledge,itinerary"
    )


def test_landmark_identify_default_and_statuses(client):
    assert client.post("/api/landmark/identify").json()["status"] == "recognized"
    assert client.post("/api/landmark/identify?status=uncertain").json()["status"] == "uncertain"
    assert client.post("/api/landmark/identify?status=unknown").json()["landmark"] is None
    assert client.post("/api/landmark/identify?status=nope").status_code == 400


def test_knowledge_endpoints(client):
    assert client.get("/api/knowledge/search?q=koutoubia").json()["items"]
    assert client.get("/api/knowledge/sources").json()["items"]


def test_itinerary_endpoints(client):
    data = client.post("/api/itinerary", json={"city_ids": ["marrakech"]}).json()
    assert data["days"][0]["steps"][0]["index"] == 0
    assert len(client.get("/api/pois").json()["items"]) == 3
    assert client.get("/api/route").json()["type"] == "FeatureCollection"


def test_unmocked_planner_unavailable_returns_503(client, monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "")

    response = client.post("/api/itinerary", json={})

    assert response.status_code == 503
    assert response.json()["detail"] == "Service 'planner' indisponible"
