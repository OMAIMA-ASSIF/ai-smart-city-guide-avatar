from qdrant_client import QdrantClient
from qdrant_client.models import (Distance, FieldCondition, Filter, MatchAny, MatchValue,
                                  PointStruct, VectorParams)

COLLECTION = "knowledge"


class KnowledgeStore:
    """url : ':memory:' (tests), 'http://...' (serveur Qdrant) ou un dossier local."""

    def __init__(self, url: str, dim: int):
        if url == ":memory:":
            self.client = QdrantClient(":memory:")
        elif url.startswith("http"):
            self.client = QdrantClient(url=url)
        else:
            self.client = QdrantClient(path=url)
        self.dim = dim

    def recreate(self):
        if self.client.collection_exists(COLLECTION):
            self.client.delete_collection(COLLECTION)
        self.client.create_collection(
            COLLECTION, vectors_config=VectorParams(size=self.dim, distance=Distance.COSINE))

    def ensure(self):
        """Crée la collection si elle n'existe pas encore."""
        if not self.client.collection_exists(COLLECTION):
            self.recreate()

    def count(self) -> int:
        return self.client.count(COLLECTION).count

    def upsert_chunks(self, chunks, vectors):
        points = [PointStruct(id=i, vector=v, payload=c.model_dump())
                  for i, (c, v) in enumerate(zip(chunks, vectors))]
        for i in range(0, len(points), 128):
            self.client.upsert(COLLECTION, points[i:i + 128])

    def search(self, vector, k=4, landmark_id=None, city_id=None):
        must = []
        if landmark_id:
            must.append(FieldCondition(key="landmark_id", match=MatchValue(value=landmark_id)))
        if city_id:
            match = MatchValue(value=city_id) if isinstance(city_id, str) else MatchAny(any=list(city_id))
            must.append(FieldCondition(key="city_id", match=match))
        res = self.client.query_points(COLLECTION, query=vector, limit=k,
                                       query_filter=Filter(must=must) if must else None)
        return res.points
