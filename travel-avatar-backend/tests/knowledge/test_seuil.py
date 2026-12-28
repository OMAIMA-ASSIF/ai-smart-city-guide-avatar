from types import SimpleNamespace

from src.knowledge.retriever import KnowledgeRetriever

PAYLOAD = {"text": "t", "title": "T", "source_url": "u", "license": "l", "lang": "fr"}


def make(*scores):
    hits = [SimpleNamespace(score=s, payload=PAYLOAD) for s in scores]
    embedder = SimpleNamespace(embed_query=lambda q: [0.0])
    store = SimpleNamespace(search=lambda *a, **k: hits)
    return KnowledgeRetriever(embedder, store, min_score=0.8)


def test_best_passage_opens_the_gate_for_all():
    assert len(make(0.9, 0.7).search("q")) == 2


def test_refuses_when_best_is_below():
    assert make(0.7, 0.6).search("q") == []
