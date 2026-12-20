"""Index des photos de reference : un vecteur par image, recherche par similarite cosinus.

L'index est en memoire (numpy) et se sauvegarde dans un fichier .npz. Les vecteurs sont normalises :
le produit scalaire est donc la similarite cosinus. La recherche regroupe les resultats par lieu
(on garde le meilleur score de chaque lieu).
"""

import hashlib
from pathlib import Path
from typing import Protocol, Sequence

import numpy as np
from PIL import Image

from .registry import LANDMARKS_DIR, LandmarkRegistry

DEFAULT_INDEX_PATH = LANDMARKS_DIR / "index" / "landmarks.npz"


class ImageEmbedder(Protocol):
    def embed_images(self, images: Sequence[Image.Image]) -> np.ndarray: ...


def references_signature(registry: LandmarkRegistry, model_name: str, pretrained: str,
                         base_dir: Path = LANDMARKS_DIR) -> str:
    """Empreinte du modele et des photos de reference : change des qu'une photo ou le modele change."""
    h = hashlib.sha1(f"{model_name}|{pretrained}".encode())
    for lm in registry:
        for rel in sorted(lm.ref_images):
            h.update(f"{lm.id}|{rel}|{(base_dir / rel).stat().st_size}".encode())
    return h.hexdigest()


def _normalize(v: np.ndarray) -> np.ndarray:
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(n == 0, 1.0, n)


class LandmarkIndex:
    def __init__(self, vectors: np.ndarray | None = None, ids: Sequence[str] = (),
                 sources: Sequence[str] = (), signature: str = ""):
        self.vectors = np.zeros((0, 0), dtype=np.float32) if vectors is None else vectors.astype(np.float32)
        self.ids = list(ids)
        self.sources = list(sources)  # chemin de la photo, relatif a data/landmarks/
        self.signature = signature
        if len(self.ids) != len(self.vectors) or len(self.sources) != len(self.vectors):
            raise ValueError("vecteurs, identifiants et sources doivent avoir la meme longueur")

    def __len__(self) -> int:
        return len(self.ids)

    @property
    def place_ids(self) -> list[str]:
        return sorted(set(self.ids))

    # ------------------------------------------------------------------ construction
    @classmethod
    def build(cls, registry: LandmarkRegistry, embedder: ImageEmbedder, base_dir: Path = LANDMARKS_DIR,
              batch_size: int = 16, signature: str = "") -> "LandmarkIndex":
        pairs = [(lm.id, rel) for lm in registry for rel in lm.ref_images]
        vectors, ids, sources = [], [], []
        for start in range(0, len(pairs), batch_size):
            chunk = pairs[start:start + batch_size]
            images = []
            for _, rel in chunk:
                with Image.open(base_dir / rel) as im:
                    images.append(im.convert("RGB"))
            vectors.append(embedder.embed_images(images))
            ids += [lid for lid, _ in chunk]
            sources += [rel for _, rel in chunk]
        matrix = np.concatenate(vectors, axis=0) if vectors else np.zeros((0, 0), dtype=np.float32)
        return cls(matrix, ids, sources, signature)

    # ------------------------------------------------------------------ recherche
    def search(self, vector: np.ndarray, k: int = 5) -> list[tuple[str, float]]:
        """Les k lieux les plus proches : [(identifiant, score cosinus)], du meilleur au moins bon."""
        if len(self) == 0:
            return []
        q = _normalize(np.asarray(vector, dtype=np.float32))
        if q.shape != (self.vectors.shape[1],):
            raise ValueError(f"vecteur de forme {q.shape}, attendu ({self.vectors.shape[1]},)")
        scores = self.vectors @ q
        best: dict[str, float] = {}
        for lid, s in zip(self.ids, scores):
            if lid not in best or s > best[lid]:
                best[lid] = float(s)
        return sorted(best.items(), key=lambda kv: kv[1], reverse=True)[:k]

    # ------------------------------------------------------------------ sauvegarde
    def save(self, path: Path | str = DEFAULT_INDEX_PATH) -> Path:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        np.savez(path, vectors=self.vectors, ids=np.array(self.ids, dtype=str),
                 sources=np.array(self.sources, dtype=str), signature=np.array(self.signature, dtype=str))
        return path

    @classmethod
    def load(cls, path: Path | str = DEFAULT_INDEX_PATH) -> "LandmarkIndex":
        with np.load(Path(path), allow_pickle=False) as data:
            return cls(data["vectors"], data["ids"].tolist(), data["sources"].tolist(), str(data["signature"]))
