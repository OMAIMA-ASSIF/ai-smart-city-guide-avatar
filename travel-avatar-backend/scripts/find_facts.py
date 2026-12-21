"""Affiche des phrases à chiffres d'un lieu, pour écrire des questions de référence.

Usage : python scripts/find_facts.py koutoubia fr
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.knowledge.loader import load_corpus  # noqa: E402

landmark, lang = sys.argv[1], sys.argv[2]
for d in load_corpus(ROOT / "data" / "corpus" / "raw"):
    if d.landmark_id != landmark or d.lang != lang:
        continue
    print(f"\n== {d.id} ==")
    shown = 0
    for s in re.split(r"(?<=[.!?])\s+", d.text.replace("\n", " ")):
        if re.search(r"\d", s) and 40 < len(s) < 260:
            print(f"- {s.strip()}")
            shown += 1
            if shown >= 12:
                break
