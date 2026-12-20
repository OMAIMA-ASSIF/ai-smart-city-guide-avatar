import json
import re
from pathlib import Path

import pytest

from src.vision.registry import LandmarkRegistry, RegistryError, load_landmarks

FIXTURES = Path(__file__).resolve().parents[3] / "docs" / "fixtures"
SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def _entry(landmark_id="demo", **overrides):
    entry = {
        "id": landmark_id,
        "name": {"fr": "Demo", "en": "Demo", "ar": "تجربة"},
        "city_id": "marrakech",
        "lat": 31.6,
        "lng": -8.0,
        "type": "monument",
        "ref_images": [],
    }
    entry.update(overrides)
    return entry


def _write(tmp_path, data):
    path = tmp_path / "landmarks.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


# --- le vrai fichier du projet ------------------------------------------------
def test_real_file_loads_and_images_exist():
    landmarks = load_landmarks()  # check_files=True : toutes les images existent
    assert len(landmarks) >= 21


def test_real_ids_are_slugs():
    for landmark_id in load_landmarks():
        assert SLUG.match(landmark_id), landmark_id


def test_real_coordinates_are_in_morocco():
    # attrape une inversion lat/lng ou une faute de signe
    for lm in load_landmarks().values():
        assert 27 <= lm.lat <= 36, lm.id
        assert -14 <= lm.lng <= -1, lm.id


def test_real_names_are_filled_in_three_languages():
    for lm in load_landmarks().values():
        assert lm.name.fr and lm.name.en and lm.name.ar, lm.id


def test_fixture_ids_exist_in_registry():
    registry = LandmarkRegistry.from_file()
    for status in ("recognized", "uncertain", "unknown"):
        fixture = json.loads((FIXTURES / f"landmark_result.{status}.json").read_text("utf-8"))
        for candidate in fixture["top_k"]:
            assert candidate["id"] in registry, candidate["id"]
        if fixture["landmark"]:
            assert fixture["landmark"]["id"] in registry


# --- cas d'erreur -------------------------------------------------------------
def test_duplicate_id_is_rejected(tmp_path):
    path = _write(tmp_path, [_entry("a"), _entry("a")])
    with pytest.raises(RegistryError, match="double"):
        load_landmarks(path)


def test_missing_reference_image_is_rejected(tmp_path):
    path = _write(tmp_path, [_entry("a", ref_images=["refs/a/01.jpg"])])
    with pytest.raises(RegistryError, match="introuvable"):
        load_landmarks(path)


def test_missing_image_ignored_when_check_disabled(tmp_path):
    path = _write(tmp_path, [_entry("a", ref_images=["refs/a/01.jpg"])])
    assert "a" in load_landmarks(path, check_files=False)


def test_invalid_entry_is_rejected(tmp_path):
    path = _write(tmp_path, [_entry("a", type="castle")])
    with pytest.raises(RegistryError, match="invalide"):
        load_landmarks(path)


def test_missing_file_is_rejected(tmp_path):
    with pytest.raises(RegistryError, match="introuvable"):
        load_landmarks(tmp_path / "absent.json")


# --- registre -----------------------------------------------------------------
def test_get_and_unknown_id(tmp_path):
    registry = LandmarkRegistry.from_file(_write(tmp_path, [_entry("a")]))
    assert registry.get("a").name_for("fr") == "Demo"
    assert registry.get("a").name_for("xx") == "Demo"  # langue inconnue -> anglais
    with pytest.raises(KeyError):
        registry.get("zzz")
