"""Indexe le corpus dans Qdrant.

Exemples (depuis travel-avatar-backend/) :
    python scripts/ingest_corpus.py --rebuild --qdrant http://localhost:6333
    python scripts/ingest_corpus.py --rebuild          (index local, sans serveur)
"""
import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv                  # noqa: E402

from src.knowledge.chunking import split           # noqa: E402
from src.knowledge.embeddings import TextEmbedder  # noqa: E402
from src.knowledge.loader import load_corpus        # noqa: E402
from src.knowledge.store import KnowledgeStore      # noqa: E402

load_dotenv(ROOT / ".env")

ap = argparse.ArgumentParser()
ap.add_argument("--rebuild", action="store_true")
ap.add_argument("--lang")
ap.add_argument("--model", default=os.getenv("TEXT_EMBEDDING_MODEL") or "intfloat/multilingual-e5-small")
ap.add_argument("--qdrant", default=os.getenv("QDRANT_URL") or str(ROOT / "data" / "qdrant_local"))
args = ap.parse_args()

docs = [d for d in load_corpus(ROOT / "data" / "corpus" / "raw")
        if not args.lang or d.lang == args.lang]
chunks = [c for d in docs for c in split(d)]
print(f"{len(docs)} documents -> {len(chunks)} passages")

embedder = TextEmbedder(args.model)
store = KnowledgeStore(args.qdrant, embedder.dim)
if args.rebuild:
    store.recreate()
else:
    store.ensure()
store.upsert_chunks(chunks, embedder.embed_documents([c.text for c in chunks]))
print(f"{store.count()} passages indexés dans {args.qdrant}")
