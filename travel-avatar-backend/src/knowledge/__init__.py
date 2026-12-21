def build_retriever(config):
    """Seule fonction appelée par M5. Imports tardifs pour ne pas charger torch ailleurs."""
    from .embeddings import TextEmbedder
    from .retriever import KnowledgeRetriever
    from .store import KnowledgeStore

    embedder = TextEmbedder(config.EMBEDDING_MODEL)
    store = KnowledgeStore(config.QDRANT_URL, embedder.dim)
    return KnowledgeRetriever(embedder, store, config.KNOWLEDGE_MIN_SCORE)
