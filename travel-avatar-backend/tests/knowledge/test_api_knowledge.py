from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.api.knowledge import router


class FakeRetriever:
    def search(self, query, lang, landmark_id=None, k=4):
        return [
            SimpleNamespace(
                title="Koutoubia",
                source_url="https://fr.wikipedia.org/wiki/Mosquee_Koutoubia",
                license="CC BY-SA 4.0",
                lang="fr",
                text="La Koutoubia est une mosquee de Marrakech. " * 10,
            )
        ]


@pytest.fixture(autouse=True)
def real_mode(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "")


def make_client():
    app = FastAPI()
    app.include_router(router)
    app.state.retriever = FakeRetriever()
    return TestClient(app)


def test_search_returns_items_with_source():
    r = make_client().get("/api/knowledge/search", params={"q": "Koutoubia"})
    assert r.status_code == 200
    item = r.json()["items"][0]
    assert item["n"] == 1
    assert item["source_url"].startswith("https://")
    assert len(item["snippet"]) <= 300


def test_search_rejects_short_query():
    assert make_client().get("/api/knowledge/search", params={"q": "a"}).status_code == 422


def test_sources_lists_corpus():
    r = make_client().get("/api/knowledge/sources")
    assert r.status_code == 200
    assert len(r.json()["items"]) >= 1


def test_search_mock_mode(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "knowledge")
    r = make_client().get("/api/knowledge/search", params={"q": "Now tell me about Fez"})
    assert r.status_code == 200
    assert r.json() == {"items": []}
