"""Reconnaisseur : statuts, langue des noms, images invalides, assemblage automatique. Faux embedder (couleurs)."""

import io
import json
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image

from src.vision import build_recognizer
from src.vision.abstention import save_thresholds
from src.vision.index import LandmarkIndex
from src.vision.prompts import prompts_for
from src.vision.recognizer import LandmarkRecognizer
from src.vision.registry import LandmarkRegistry
from src.vision.schemas import Landmark, Thresholds

COLORS = {"rouge": (200, 30, 30), "vert": (30, 200, 30), "bleu": (30, 30, 200)}


def _unit(rgb):
    v = np.array(rgb, dtype=np.float32)
    return v / np.linalg.norm(v)


class FakeEmbedder:
    """Image : couleur moyenne. Texte : la couleur du lieu cite (ou un vecteur neutre)."""

    def __init__(self):
        self.image_calls = 0

    def embed_images(self, images):
        self.image_calls += 1
        return np.array([_unit(np.asarray(im, dtype=np.float32).reshape(-1, 3).mean(axis=0)) for im in images])

    def embed_image(self, image):
        return self.embed_images([image])[0]

    def embed_text(self, texts):
        pure = {"rouge": (255, 0, 0), "vert": (0, 255, 0), "bleu": (0, 0, 255)}  # proche des photos, pas identique
        out = []
        for t in texts:
            hit = next((c for name, c in pure.items() if name in t.lower()), (1, 1, 1))
            out.append(_unit(hit))
        return np.array(out)


def _png(rgb):
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), rgb).save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture
def parts(tmp_path):
    entries = []
    for lid, rgb in COLORS.items():
        rel = f"refs/{lid}/01.jpg"
        (tmp_path / "refs" / lid).mkdir(parents=True)
        Image.new("RGB", (32, 32), rgb).save(tmp_path / rel, "JPEG", quality=95)
        entries.append({"id": lid, "name": {"fr": f"{lid}-fr", "en": f"{lid}-en", "ar": f"{lid}-ar"},
                        "city_id": "marrakech", "lat": 31.6, "lng": -8.0, "type": "monument", "ref_images": [rel]})
    path = tmp_path / "landmarks.json"
    path.write_text(json.dumps(entries), encoding="utf-8")
    registry = LandmarkRegistry.from_file(path)
    embedder = FakeEmbedder()
    index = LandmarkIndex.build(registry, embedder, tmp_path)
    return registry, index, embedder


def _recognizer(parts, thresholds, text_weight=0.0):
    registry, index, embedder = parts
    return LandmarkRecognizer(registry, index, embedder, thresholds, text_weight=text_weight)


LOOSE = Thresholds(hi=0.95, lo=0.60, margin=0.05)


def test_recognized(parts):
    result = _recognizer(parts, LOOSE).identify(_png((210, 35, 25)))
    assert result.status == "recognized"
    assert result.landmark.id == "rouge"
    assert result.top_k[0].id == "rouge" and result.top_k[0].score > 0.99
    assert result.thresholds == LOOSE and result.latency_ms >= 0


def test_uncertain_when_two_places_are_close(parts):
    result = _recognizer(parts, LOOSE).identify(_png((120, 120, 30)))  # entre rouge et vert
    assert result.status == "uncertain" and result.landmark is None
    assert {c.id for c in result.top_k[:2]} == {"rouge", "vert"}


def test_unknown_when_nothing_is_similar_enough(parts):
    result = _recognizer(parts, Thresholds(hi=0.999, lo=0.95, margin=0.0)).identify(_png((120, 120, 30)))
    assert result.status == "unknown" and result.landmark is None
    assert result.top_k  # on garde les candidats pour l'affichage


def test_names_follow_the_requested_language(parts):
    rec = _recognizer(parts, LOOSE)
    assert rec.identify(_png((210, 35, 25)), lang="fr").top_k[0].name == "rouge-fr"
    assert rec.identify(_png((210, 35, 25)), lang="ar").top_k[0].name == "rouge-ar"
    assert rec.identify(_png((210, 35, 25)), lang="xx").top_k[0].name == "rouge-en"  # langue inconnue -> anglais


def test_top_k_is_sorted_limited_and_covers_each_place_once(parts):
    registry, index, embedder = parts
    rec = LandmarkRecognizer(registry, index, embedder, LOOSE, text_weight=0.0, k=2)
    result = rec.identify(_png((30, 200, 30)))
    scores = [c.score for c in result.top_k]
    assert len(result.top_k) == 2 and scores == sorted(scores, reverse=True)
    assert len({c.id for c in result.top_k}) == 2


def test_text_is_mixed_into_the_score(parts):
    plain = _recognizer(parts, LOOSE, text_weight=0.0).identify(_png((210, 35, 25))).top_k[0].score
    mixed = _recognizer(parts, LOOSE, text_weight=2.0).identify(_png((210, 35, 25)))
    assert mixed.top_k[0].id == "rouge"
    assert mixed.top_k[0].score != plain  # le texte "rouge" est aussi proche, mais pas identique


def test_component_scores_split_photos_and_text(parts):
    vector = parts[2].embed_image(Image.fromarray(np.full((8, 8, 3), (210, 35, 25), dtype=np.uint8)))
    no_text = _recognizer(parts, LOOSE, text_weight=0.0)
    image, text = no_text.component_scores(vector)
    assert text is None and image.shape == (len(no_text.place_ids),)

    mixed = _recognizer(parts, LOOSE, text_weight=2.0)
    image2, text2 = mixed.component_scores(vector)
    assert np.allclose(image, image2) and text2.shape == image2.shape
    best = max(mixed.rank(vector), key=lambda p: p[1])
    expected = (image2 + 2.0 * text2) / 3.0
    assert np.isclose(best[1], expected.max(), atol=1e-6)  # rank() combine bien ces deux scores


def test_unreadable_image_raises_a_clear_error(parts):
    with pytest.raises(ValueError, match="image illisible"):
        _recognizer(parts, LOOSE).identify(b"ceci n'est pas une image")


def test_prompts_use_name_and_city_or_catalogue_override():
    lm = Landmark(id="x", name={"fr": "X", "en": "Koutoubia Mosque", "ar": "ك"}, city_id="marrakech",
                  lat=31.6, lng=-8.0, type="monument")
    assert any("Koutoubia Mosque" in p and "Marrakech" in p for p in prompts_for(lm))
    city = lm.model_copy(update={"type": "city", "name": lm.name.model_copy(update={"en": "Rabat"})})
    assert all("Rabat" in p for p in prompts_for(city))
    custom = lm.model_copy(update={"text_prompts": {"en": ["a minaret"]}})
    assert prompts_for(custom) == ["a minaret"]


# ---- build_recognizer : catalogue reel (37 lieux), faux embedder ------------------------------------------
def test_build_recognizer_builds_then_reuses_the_index(tmp_path):
    index_path, thr_path = tmp_path / "index.npz", tmp_path / "thresholds.json"
    first = FakeEmbedder()
    rec = build_recognizer(embedder=first, index_path=index_path, thresholds_path=thr_path)
    assert first.image_calls > 0 and index_path.exists()
    assert len(rec.place_ids) == 37 and len(rec.index) == 148

    second = FakeEmbedder()
    build_recognizer(embedder=second, index_path=index_path, thresholds_path=thr_path)
    assert second.image_calls == 0  # index a jour : rien n'est recalcule


def test_build_recognizer_rebuilds_a_stale_index(tmp_path):
    index_path = tmp_path / "index.npz"
    build_recognizer(embedder=FakeEmbedder(), index_path=index_path, thresholds_path=tmp_path / "t.json")
    stale = LandmarkIndex.load(index_path)
    stale.signature = "perime"
    stale.save(index_path)
    again = FakeEmbedder()
    build_recognizer(embedder=again, index_path=index_path, thresholds_path=tmp_path / "t.json")
    assert again.image_calls > 0


def test_build_recognizer_thresholds_come_from_file_then_config(tmp_path):
    kwargs = {"embedder": FakeEmbedder(), "index_path": tmp_path / "index.npz"}
    config = SimpleNamespace(LANDMARK_THRESHOLD_HI=0.7, LANDMARK_THRESHOLD_LO=0.3, LANDMARK_MARGIN=0.1)
    from_config = build_recognizer(config, thresholds_path=tmp_path / "absent.json", **kwargs)
    assert from_config.thresholds == Thresholds(hi=0.7, lo=0.3, margin=0.1)

    save_thresholds(Thresholds(hi=0.45, lo=0.40, margin=0.03), tmp_path / "t.json")
    from_file = build_recognizer(config, thresholds_path=tmp_path / "t.json", **kwargs)
    assert from_file.thresholds == Thresholds(hi=0.45, lo=0.40, margin=0.03)
