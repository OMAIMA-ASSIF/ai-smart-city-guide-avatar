from .schemas import RetrievedPassage


class KnowledgeRetriever:
    def __init__(self, embedder, store, min_score: float = 0.35):
        self.embedder, self.store, self.min_score = embedder, store, min_score

    def search(self, query, lang="fr", landmark_id=None, city_id=None, k=4):
        vec = self.embedder.embed_query(query)
        hits = self.store.search(vec, k=k, landmark_id=landmark_id, city_id=city_id)
        # Le seuil décide sur le MEILLEUR passage (comme au calibrage), puis on garde les k.
        if not hits or hits[0].score < self.min_score:
            return []       # liste vide = « je ne sais pas »
        return [
            RetrievedPassage(text=h.payload["text"], score=h.score,
                             title=h.payload["title"], source_url=h.payload["source_url"],
                             license=h.payload["license"], lang=h.payload["lang"],
                             landmark_id=h.payload.get("landmark_id"))
            for h in hits
        ]

    @staticmethod
    def to_context(passages) -> str:
        return "\n".join(f"[{i}] {p.title} ({p.source_url}) : {p.text}"
                         for i, p in enumerate(passages, 1))