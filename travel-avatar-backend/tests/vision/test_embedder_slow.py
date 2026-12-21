"""Verification avec le VRAI modele CLIP (telechargement des poids, quelques dizaines de secondes sur CPU).
Exclus de la CI : `pytest -m slow tests/vision` pour les lancer."""

import numpy as np
import pytest
from PIL import Image

from src.vision.embedder import ClipEmbedder
from src.vision.index import LandmarkIndex
from src.vision.registry import LANDMARKS_DIR, LandmarkRegistry

pytestmark = pytest.mark.slow


@pytest.fixture(scope="module")
def embedder():
    return ClipEmbedder()


def test_embeddings_have_the_right_shape_and_are_normalized(embedder):
    vectors = embedder.embed_images([Image.new("RGB", (64, 64), "red"), Image.new("RGB", (64, 64), "blue")])
    assert vectors.shape == (2, embedder.dim) and embedder.dim == 512
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1.0, atol=1e-4)


def test_text_and_image_embeddings_share_the_same_space(embedder):
    assert embedder.embed_text(["une photo de la Koutoubia"]).shape == (1, embedder.dim)


def test_a_reference_photo_finds_its_own_place(embedder):
    """Verifie le montage image -> vecteur -> index (pas la precision de reconnaissance)."""
    full = LandmarkRegistry.from_file()
    ids = ["koutoubia", "bahia-palace", "bab-boujloud", "hassan-tower", "ouzoud-waterfalls"]
    subset = LandmarkRegistry({i: full.get(i) for i in ids})
    index = LandmarkIndex.build(subset, embedder)
    assert len(index) == len(ids) * 4
    with Image.open(LANDMARKS_DIR / full.get("koutoubia").ref_images[0]) as im:
        best_id, best_score = index.search(embedder.embed_image(im), k=1)[0]
    assert best_id == "koutoubia" and best_score > 0.99


def test_recognizer_end_to_end_with_the_real_model():
    """Reconnaissance complete : une photo de reference est reconnue, une photo hors liste ne l'est jamais."""
    from src.vision import build_recognizer

    recognizer = build_recognizer(embedder=ClipEmbedder())
    reference = (LANDMARKS_DIR / "refs" / "koutoubia").glob("*.jpg")
    known = recognizer.identify(next(iter(reference)).read_bytes())
    assert known.status == "recognized" and known.landmark.id == "koutoubia"

    stranger = next((LANDMARKS_DIR / "eval" / "out_of_domain").glob("*.jpg"))
    assert recognizer.identify(stranger.read_bytes()).status != "recognized"


def test_identify_endpoint_with_the_real_recognizer():
    """Une vraie photo envoyee a l'endpoint, reconnue par le vrai modele."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from src.api import landmark
    from src.vision import build_recognizer

    app = FastAPI()
    app.include_router(landmark.router)
    app.state.recognizer = build_recognizer(embedder=ClipEmbedder())
    client = TestClient(app)

    photo = next((LANDMARKS_DIR / "refs" / "bab-agnaou").glob("*.jpg")).read_bytes()
    body = client.post("/api/landmark/identify?lang=fr", content=photo, headers={"content-type": "image/jpeg"}).json()
    assert body["status"] == "recognized" and body["landmark"]["id"] == "bab-agnaou"
    assert body["landmark"]["city"] == "Marrakech" and 0.4 < body["top_k"][0]["score"] < 1.0

    stranger = next((LANDMARKS_DIR / "eval" / "out_of_domain").glob("*.jpg")).read_bytes()
    other = client.post("/api/landmark/identify", content=stranger, headers={"content-type": "image/jpeg"}).json()
    assert other["status"] != "recognized"
