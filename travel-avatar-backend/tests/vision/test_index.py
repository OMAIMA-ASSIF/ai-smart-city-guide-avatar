"""Index des references : logique testee avec un faux embedder (couleur moyenne), sans modele CLIP."""

import json

import numpy as np
import pytest
from PIL import Image

from src.vision.embedder import ClipEmbedder
from src.vision.index import LandmarkIndex, references_signature
from src.vision.registry import LandmarkRegistry

COLORS = {  # lieu -> deux photos de couleurs voisines
    "rouge": [(200, 30, 30), (220, 40, 20)],
    "vert": [(30, 200, 30), (40, 220, 20)],
    "bleu": [(30, 30, 200), (20, 40, 220)],
}


class FakeEmbedder:
    """Couleur moyenne normalisee : deux images de meme teinte sont proches, de teintes differentes, eloignees."""

    def embed_images(self, images):
        v = np.array([np.asarray(im, dtype=np.float32).reshape(-1, 3).mean(axis=0) for im in images])
        return v / np.linalg.norm(v, axis=1, keepdims=True)


def _solid(color, size=(32, 32)):
    return Image.new("RGB", size, color)


@pytest.fixture
def registry(tmp_path):
    entries = []
    for lid, shades in COLORS.items():
        refs = []
        for i, color in enumerate(shades, start=1):
            rel = f"refs/{lid}/{i:02d}.jpg"
            (tmp_path / "refs" / lid).mkdir(parents=True, exist_ok=True)
            _solid(color).save(tmp_path / rel, "JPEG", quality=95)
            refs.append(rel)
        entries.append({"id": lid, "name": {"fr": lid, "en": lid, "ar": lid}, "city_id": "marrakech",
                        "lat": 31.6, "lng": -8.0, "type": "monument", "ref_images": refs})
    path = tmp_path / "landmarks.json"
    path.write_text(json.dumps(entries), encoding="utf-8")
    return LandmarkRegistry.from_file(path)


def test_build_makes_one_vector_per_photo(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path, batch_size=4)
    assert len(index) == 6
    assert index.place_ids == ["bleu", "rouge", "vert"]
    assert index.vectors.shape == (6, 3)


def test_search_returns_the_right_place_first(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path)
    query = FakeEmbedder().embed_images([_solid((210, 35, 25))])[0]
    best_id, best_score = index.search(query, k=3)[0]
    assert best_id == "rouge"
    assert best_score > 0.99


def test_search_groups_results_by_place(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path)
    results = index.search(FakeEmbedder().embed_images([_solid((30, 210, 30))])[0], k=10)
    ids = [r[0] for r in results]
    assert sorted(ids) == ["bleu", "rouge", "vert"]  # chaque lieu une seule fois malgre 2 photos
    scores = [r[1] for r in results]
    assert scores == sorted(scores, reverse=True)


def test_search_respects_k(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path)
    assert len(index.search(np.array([1.0, 0.0, 0.0]), k=2)) == 2


def test_search_on_empty_index_returns_nothing():
    assert LandmarkIndex().search(np.array([1.0, 0.0, 0.0])) == []


def test_search_rejects_wrong_vector_size(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path)
    with pytest.raises(ValueError):
        index.search(np.ones(5))


def test_save_and_load_roundtrip(registry, tmp_path):
    index = LandmarkIndex.build(registry, FakeEmbedder(), tmp_path, signature="abc")
    path = index.save(tmp_path / "out" / "index.npz")
    loaded = LandmarkIndex.load(path)
    assert loaded.ids == index.ids and loaded.sources == index.sources and loaded.signature == "abc"
    assert np.allclose(loaded.vectors, index.vectors)


def test_signature_changes_with_photos_or_model(registry, tmp_path):
    base = references_signature(registry, "m", "p", tmp_path)
    assert base == references_signature(registry, "m", "p", tmp_path)  # stable
    assert base != references_signature(registry, "autre", "p", tmp_path)
    _solid((200, 30, 30), size=(300, 300)).save(tmp_path / "refs" / "rouge" / "01.jpg", "JPEG")  # photo modifiee
    assert base != references_signature(registry, "m", "p", tmp_path)


def test_mismatched_lengths_are_rejected():
    with pytest.raises(ValueError):
        LandmarkIndex(np.zeros((2, 3)), ["a"], ["x", "y"])


def test_embedder_does_not_load_the_model_until_used():
    embedder = ClipEmbedder()
    assert embedder._model is None
    assert embedder.model_name and embedder.pretrained
