"""Controle du jeu d'images (references, test, hors liste) : fichiers valides, licences libres,
aucune fuite entre references et test, etiquettes coherentes avec landmarks.json."""

import csv
import re
from collections import Counter
from pathlib import Path

import pytest
from PIL import Image

from src.vision.registry import LANDMARKS_DIR, load_landmarks

SOURCES = LANDMARKS_DIR / "SOURCES.csv"
LABELS = LANDMARKS_DIR / "eval" / "labels.csv"
LICENSE_OK = re.compile(r"^(cc[- ]by(-sa)?[- ][\d.]+.*|cc0.*|public domain.*|pd.*)$", re.I)
LICENSE_BAD = re.compile(r"(^|[-\s])(nc|nd)([-\s]|$)|fair use|gfdl", re.I)
HASH_DIST = 8

pytestmark = pytest.mark.skipif(not SOURCES.exists(), reason="jeu d'images absent (scripts/fetch_landmark_images.py)")


def _rows():
    with SOURCES.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _dhash(path: Path) -> int:
    img = Image.open(path).convert("L").resize((9, 8), Image.LANCZOS)
    px = list(img.getdata())
    bits = 0
    for r in range(8):
        for c in range(8):
            bits = (bits << 1) | int(px[r * 9 + c] > px[r * 9 + c + 1])
    return bits


def test_every_listed_file_exists_and_every_file_is_listed():
    listed = {r["path"] for r in _rows()}
    for p in listed:
        assert (LANDMARKS_DIR / p).is_file(), p
    on_disk = {
        p.relative_to(LANDMARKS_DIR).as_posix()
        for p in list((LANDMARKS_DIR / "refs").rglob("*.jpg")) + list((LANDMARKS_DIR / "eval").rglob("*.jpg"))
    }
    # plus d'exception : une image sans source ni licence dans refs/ ou eval/ est refusee
    unlisted = on_disk - listed
    assert not unlisted, sorted(unlisted)[:5]


def test_images_are_valid_jpeg_and_small():
    for p in (LANDMARKS_DIR / "refs").rglob("*.jpg"):
        _check_image(p)
    for p in (LANDMARKS_DIR / "eval").rglob("*.jpg"):
        _check_image(p)


def _check_image(p: Path):
    with Image.open(p) as img:
        img.verify()
    with Image.open(p) as img:
        assert img.format == "JPEG", p
        assert max(img.size) <= 800, (p, img.size)
        assert not img.getexif(), f"metadonnees EXIF presentes : {p}"


def test_licences_are_free():
    for r in _rows():
        lic = r["license"]
        assert LICENSE_OK.match(lic) and not LICENSE_BAD.search(lic), (r["path"], lic)
        assert r["source_url"].startswith("https://commons.wikimedia.org/"), r["path"]


def test_no_source_file_used_twice():
    titles = Counter(r["commons_title"] for r in _rows())
    assert not [t for t, n in titles.items() if n > 1]


def test_labels_match_registry_and_files():
    ids = set(load_landmarks())
    with LABELS.open(encoding="utf-8") as f:
        labels = list(csv.DictReader(f))
    assert labels
    for row in labels:
        assert (LANDMARKS_DIR / "eval" / row["path"]).is_file(), row["path"]
        if row["split"] == "in_domain":
            assert row["label"] in ids, row
            assert row["path"].split("/")[1] == row["label"], row  # dossier == etiquette
        else:
            assert row["split"] == "out_of_domain" and row["label"] == "unknown", row


# Lieux pour lesquels Wikimedia Commons ne fournit pas assez de photos libres exploitables.
# A retirer d'ici quand on ajoute des photos (photos de l'equipe, autre source libre).
MIN_TESTS_EXCEPTIONS = {"hassan-ii-mosque": 8}  # categorie Commons tres petite : 12 photos utilisables


def test_split_sizes():
    ids = set(load_landmarks())
    roles = Counter((r["label"], r["role"]) for r in _rows())
    for lid in ids:
        assert roles[(lid, "test")] >= MIN_TESTS_EXCEPTIONS.get(lid, 10), lid
        assert roles[(lid, "ref")] >= 4, lid
    assert sum(n for (label, role), n in roles.items() if role == "ood") >= 50


def test_no_near_duplicates_between_references_tests_and_unknown():
    """Une photo de test proche d'une reference rendrait les mesures trop optimistes."""
    items = []  # (groupe, chemin, empreinte)
    for p in (LANDMARKS_DIR / "refs").rglob("*.jpg"):
        items.append(("ref", p, _dhash(p)))
    for p in (LANDMARKS_DIR / "eval" / "in_domain").rglob("*.jpg"):
        items.append(("test", p, _dhash(p)))
    for p in (LANDMARKS_DIR / "eval" / "out_of_domain").glob("*.jpg"):
        items.append(("ood", p, _dhash(p)))
    clashes = []
    for i, (ga, pa, ha) in enumerate(items):
        for gb, pb, hb in items[i + 1:]:
            if ga == gb == "ref" or ga == gb == "test" or ga == gb == "ood":
                continue  # on ne controle que les fuites ENTRE ensembles
            if bin(ha ^ hb).count("1") <= HASH_DIST:
                clashes.append((pa.name, pb.name, ga, gb))
    assert not clashes, clashes[:5]
