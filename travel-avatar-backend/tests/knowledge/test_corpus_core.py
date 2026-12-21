from pathlib import Path

import pytest

from src.knowledge.chunking import split
from src.knowledge.loader import load_document, load_corpus

DOC = """---
id: test_fr
title: "Lieu test"
lang: fr
source_url: "https://exemple.org/test"
license: CC BY-SA 4.0
retrieved_at: 2026-12-21
landmark_id: koutoubia
city_id: marrakech
tags: [history]
---

Introduction du lieu.

## Histoire
Texte de l'histoire. 24/7 pour 50 MAD.

## Visite
Texte de la visite.
"""


def test_load_document(tmp_path):
    p = tmp_path / "fr_test.md"
    p.write_text(DOC, encoding="utf-8")
    d = load_document(p)
    assert d.id == "test_fr" and d.retrieved_at == "2026-12-21"
    assert d.landmark_id == "koutoubia"


def test_reject_without_source(tmp_path):
    p = tmp_path / "bad.md"
    p.write_text(DOC.replace('source_url: "https://exemple.org/test"\n', ""), encoding="utf-8")
    with pytest.raises(ValueError):
        load_document(p)


def test_reject_without_license(tmp_path):
    p = tmp_path / "bad.md"
    p.write_text(DOC.replace("license: CC BY-SA 4.0\n", ""), encoding="utf-8")
    with pytest.raises(ValueError):
        load_document(p)


def test_chunking_keeps_section(tmp_path):
    p = tmp_path / "fr_test.md"
    p.write_text(DOC, encoding="utf-8")
    chunks = split(load_document(p))
    assert {c.section for c in chunks} == {"", "Histoire", "Visite"}
    assert all(c.source_url and c.license for c in chunks)


def test_chunking_long_text_overlap(tmp_path):
    long = DOC + "\n" + ("mot " * 600)
    p = tmp_path / "fr_long.md"
    p.write_text(long, encoding="utf-8")
    chunks = split(load_document(p), max_chars=300, overlap=50)
    assert len(chunks) > 3 and all(len(c.text) <= 300 for c in chunks)


def test_real_corpus_loads():
    root = Path("data/corpus/raw")
    if not root.exists():
        pytest.skip("corpus absent")
    docs = load_corpus(root)
    assert len(docs) >= 20
