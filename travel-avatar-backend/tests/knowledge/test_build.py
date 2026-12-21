from types import SimpleNamespace

from src.knowledge import build_retriever, embeddings
from src.knowledge.store import KnowledgeStore


class FakeEmbedder:
    dim = 3

    def __init__(self, model_name):
        pass


def test_build_retriever_reads_config(monkeypatch, tmp_path):
    monkeypatch.setattr(embeddings, "TextEmbedder", FakeEmbedder)
    config = SimpleNamespace(TEXT_EMBEDDING_MODEL="fake", QDRANT_URL=None,
                             DATA_DIR=tmp_path, RETRIEVAL_MIN_SCORE=0.5)
    assert build_retriever(config).min_score == 0.5


def test_ensure_creates_collection_once():
    store = KnowledgeStore(":memory:", 3)
    store.ensure()
    store.ensure()
    assert store.count() == 0
