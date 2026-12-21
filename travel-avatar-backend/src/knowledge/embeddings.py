class TextEmbedder:
    """Embeddings multilingues. Les modèles e5 exigent les préfixes 'query: ' / 'passage: '."""

    def __init__(self, model_name: str = "intfloat/multilingual-e5-small"):
        from sentence_transformers import SentenceTransformer  # import tardif (lourd)
        self.model_name = model_name
        self._e5 = "e5" in model_name.lower()
        self._model = SentenceTransformer(model_name)
        getter = (getattr(self._model, "get_embedding_dimension", None)
                  or self._model.get_sentence_embedding_dimension)
        self.dim = getter()

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if self._e5:
            texts = [f"passage: {t}" for t in texts]
        return self._model.encode(texts, normalize_embeddings=True,
                                  batch_size=16, show_progress_bar=True).tolist()

    def embed_query(self, text: str) -> list[float]:
        if self._e5:
            text = f"query: {text}"
        return self._model.encode([text], normalize_embeddings=True)[0].tolist()
