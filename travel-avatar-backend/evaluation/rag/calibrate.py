"""Scores du meilleur passage pour chaque question de qa_gold.jsonl (choix du seuil).

Depuis travel-avatar-backend/ :
    .venv-m2\\Scripts\\python.exe evaluation/rag/calibrate.py --qdrant data/qdrant_local
"""
import argparse
import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv

from src.knowledge import build_retriever

load_dotenv(ROOT / ".env")

ap = argparse.ArgumentParser()
ap.add_argument("--qdrant", help="URL serveur Qdrant ou dossier local (défaut : QDRANT_URL ou data/qdrant_local)")
args = ap.parse_args()
qdrant = args.qdrant or os.getenv("QDRANT_URL") or str(ROOT / "data/qdrant_local")

config = SimpleNamespace(
    TEXT_EMBEDDING_MODEL=os.getenv("TEXT_EMBEDDING_MODEL"),
    QDRANT_URL=qdrant,
    DATA_DIR=ROOT / "data",
    RETRIEVAL_MIN_SCORE=0.0,  # on veut voir tous les scores
)
retriever = build_retriever(config)

lines = (ROOT / "data/corpus/qa_gold.jsonl").read_text(encoding="utf-8-sig").splitlines()
rows = []
for q in (json.loads(line) for line in lines if line.strip()):
    hits = retriever.search(q["question"], q["lang"], k=1)
    rows.append((hits[0].score if hits else 0.0, q["answerable"], q["id"]))

for score, answerable, qid in sorted(rows):
    print(f"{score:.3f}  {'avec réponse' if answerable else 'PIEGE'}  {qid}")
