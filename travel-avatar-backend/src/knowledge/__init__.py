def build_retriever(config):
    """Seule fonction appelée par M5. Imports tardifs pour ne pas charger torch ailleurs."""
    from .embeddings import TextEmbedder
    from .retriever import KnowledgeRetriever
    from .store import KnowledgeStore

    embedder = TextEmbedder(config.TEXT_EMBEDDING_MODEL or "intfloat/multilingual-e5-small")
    url = config.QDRANT_URL or str(config.DATA_DIR / "qdrant_local")
    store = KnowledgeStore(url, embedder.dim)
    return KnowledgeRetriever(embedder, store, config.RETRIEVAL_MIN_SCORE)
