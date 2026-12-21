"""Valide data/corpus/qa_gold.jsonl.

Usage (depuis travel-avatar-backend/) : python scripts/validate_qa.py
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.knowledge.loader import load_corpus  # noqa: E402

REQUIRED = ("id", "lang", "question", "expected_facts", "expected_doc_ids",
            "answerable", "category")


def norm(text: str) -> str:
    return text.replace("\u00a0", " ").replace("\u202f", " ").lower()


docs = {d.id: norm(d.text) for d in load_corpus(ROOT / "data" / "corpus" / "raw")}
path = ROOT / "data" / "corpus" / "qa_gold.jsonl"
if not path.exists():
    sys.exit(f'Fichier absent : {path}')
errors, rows, seen = [], [], set()

for n, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
    if not line.strip():
        continue
    try:
        q = json.loads(line)
    except json.JSONDecodeError as e:
        errors.append(f"ligne {n}: JSON invalide ({e})")
        continue
    rows.append(q)
    missing = [k for k in REQUIRED if k not in q]
    if missing:
        errors.append(f"ligne {n}: champs manquants {missing}")
        continue
    if q["id"] in seen:
        errors.append(f"ligne {n}: id en double {q['id']}")
    seen.add(q["id"])
    if q["lang"] not in ("fr", "en", "ar"):
        errors.append(f"{q['id']}: langue inconnue {q['lang']}")
    if q["answerable"]:
        if not q["expected_doc_ids"] or not q["expected_facts"]:
            errors.append(f"{q['id']}: answerable=true exige expected_doc_ids et expected_facts")
        for doc_id in q["expected_doc_ids"]:
            if doc_id not in docs:
                errors.append(f"{q['id']}: document inconnu {doc_id}")
        known = [docs[i] for i in q["expected_doc_ids"] if i in docs]
        for fact in q["expected_facts"]:
            if known and not any(norm(fact) in t for t in known):
                errors.append(f"{q['id']}: le fait {fact!r} est absent des documents cités")
    elif q["expected_doc_ids"]:
        errors.append(f"{q['id']}: un piège (answerable=false) ne doit pas avoir de expected_doc_ids")

total = len(rows)
traps = sum(1 for q in rows if q.get("answerable") is False)
print(f"questions : {total} (pièges : {traps})")
print("par langue :", dict(Counter(q.get("lang") for q in rows)))
print("par catégorie :", dict(Counter(q.get("category") for q in rows)))
if total < 50:
    errors.append(f"il faut au moins 50 questions (actuellement {total})")
if traps < 10:
    errors.append(f"il faut au moins 10 pièges (actuellement {traps})")

print("\nPROBLÈMES :" if errors else "\nAucun problème : le fichier est valide.")
for e in errors:
    print(" -", e)

