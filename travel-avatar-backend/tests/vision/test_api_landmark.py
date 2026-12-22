"""Endpoint /api/landmark : photo -> LandmarkResult, erreurs 400 / 413 / 415, repli sur la fixture, catalogue."""

import base64
import io

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from src.api import landmark
from src.pipeline.messages import LandmarkResult
from src.vision.registry import LandmarkRegistry
from src.vision.schemas import LandmarkCandidate, RecognitionResult, Thresholds

THRESHOLDS = Thresholds(hi=0.45, lo=0.40, margin=0.03)
REGISTRY = LandmarkRegistry.from_file()


def _image_bytes(fmt="JPEG", size=(40, 30)):
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 120, 40)).save(buf, fmt)
    return buf.getvalue()


class FakeRecognizer:
    def __init__(self, status="recognized"):
        self.status = status
        self.calls = []

    def identify(self, image_bytes, lang="en"):
        self.calls.append((len(image_bytes), lang))
        ids = ["koutoubia", "bahia-palace", "bab-agnaou"]
        top_k = [LandmarkCandidate(id=i, name=REGISTRY.get(i).name_for(lang), score=round(0.52 - 0.04 * n, 4))
                 for n, i in enumerate(ids)]
        landmark_ = REGISTRY.get("koutoubia") if self.status == "recognized" else None
        return RecognitionResult(status=self.status, landmark=landmark_, top_k=top_k, thresholds=THRESHOLDS,
                                 latency_ms=12)


@pytest.fixture(autouse=True)
def configure_mock_modules(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "")


def _client(recognizer=None):
    app = FastAPI()
    app.include_router(landmark.router)
    if recognizer is not None:
        app.state.recognizer = recognizer
    return TestClient(app)


@pytest.fixture
def client():
    return _client(FakeRecognizer())


def _post(client, data, content_type="image/jpeg", **params):
    return client.post("/api/landmark/identify", content=data, headers={"content-type": content_type}, params=params)


# --------------------------------------------------------------------------------- succes
def test_raw_jpeg_returns_a_valid_landmark_result(client):
    response = _post(client, _image_bytes())
    assert response.status_code == 200
    result = LandmarkResult.model_validate(response.json())  # conforme au contrat
    assert result.status == "recognized"
    assert result.landmark.id == "koutoubia" and result.landmark.city == "Marrakech"
    assert [c.id for c in result.top_k][0] == "koutoubia" and result.latency_ms == 12


@pytest.mark.parametrize("fmt,content_type", [("PNG", "image/png"), ("WEBP", "image/webp")])
def test_other_allowed_formats(client, fmt, content_type):
    assert _post(client, _image_bytes(fmt), content_type).status_code == 200


def test_json_base64_and_data_url(client):
    b64 = base64.b64encode(_image_bytes()).decode()
    ok = client.post("/api/landmark/identify", json={"image": b64, "image_id": "photo-7"})
    assert ok.status_code == 200 and ok.json()["image_id"] == "photo-7"
    data_url = client.post("/api/landmark/identify", json={"image": f"data:image/jpeg;base64,{b64}"})
    assert data_url.status_code == 200


def test_language_is_passed_to_the_recognizer_and_names_follow_it():
    recognizer = FakeRecognizer()
    response = _post(_client(recognizer), _image_bytes(), lang="fr", image_id="abc")
    assert recognizer.calls[0][1] == "fr"
    body = response.json()
    assert body["landmark"]["name"] == "Mosquée Koutoubia" and body["image_id"] == "abc"


@pytest.mark.parametrize("status", ["uncertain", "unknown"])
def test_other_statuses_have_no_landmark(status):
    body = _post(_client(FakeRecognizer(status)), _image_bytes()).json()
    assert body["status"] == status and body["landmark"] is None and len(body["top_k"]) == 3


# --------------------------------------------------------------------------------- erreurs
def test_unsupported_content_type_is_415(client):
    assert _post(client, b"hello", "text/plain").status_code == 415


def test_gif_is_415_even_if_declared_as_jpeg(client):
    assert _post(client, _image_bytes("GIF"), "image/jpeg").status_code == 415


def test_corrupt_image_is_400(client):
    assert _post(client, b"\xff\xd8\xff not really a jpeg").status_code == 400


def test_empty_body_is_400(client):
    assert _post(client, b"").status_code == 400


def test_json_without_image_or_with_bad_base64_is_400(client):
    assert client.post("/api/landmark/identify", json={"nope": 1}).status_code == 400
    assert client.post("/api/landmark/identify", json={"image": "%%% pas du base64 %%%"}).status_code == 400


def test_too_heavy_image_is_413(client, monkeypatch):
    monkeypatch.setattr(landmark, "MAX_IMAGE_BYTES", 100)
    assert _post(client, _image_bytes(size=(200, 200))).status_code == 413


def test_invalid_language_is_400(client):
    assert _post(client, _image_bytes(), lang="de").status_code == 400


# --------------------------------------------------------------------------------- mode simule
def test_without_recognizer_the_fixture_is_returned(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "landmark")

    client = _client()

    assert client.post("/api/landmark/identify").json()["status"] == "recognized"
    assert client.post("/api/landmark/identify?status=uncertain").json()["status"] == "uncertain"
    assert client.post("/api/landmark/identify?status=nope").status_code == 400


def test_mock_modules_forces_the_fixture_even_with_a_recognizer(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "landmark")
    recognizer = FakeRecognizer()
    response = _client(recognizer).post("/api/landmark/identify?status=unknown")
    assert response.json()["status"] == "unknown" and recognizer.calls == []


def test_without_recognizer_and_without_mock_it_is_501(monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "")
    assert _client().post("/api/landmark/identify").status_code == 501


# --------------------------------------------------------------------------------- catalogue
def test_catalogue_listing_and_detail(client):
    items = client.get("/api/landmark").json()["items"]
    assert len(items) == len(REGISTRY) and {"id", "name", "city_id", "lat", "lng", "type"} <= set(items[0])
    detail = client.get("/api/landmark/koutoubia").json()
    assert detail["name"]["fr"] == "Mosquée Koutoubia" and detail["wikidata_id"] == "Q1137533"
    assert client.get("/api/landmark/nulle-part").status_code == 404
