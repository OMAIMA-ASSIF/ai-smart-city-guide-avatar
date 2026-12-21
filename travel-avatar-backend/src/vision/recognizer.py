"""Reconnaissance d'un lieu a partir d'une photo.

Score d'un lieu = melange de deux comparaisons CLIP :
  - photo recue  vs  photos de reference du lieu (meilleure similarite cosinus)
  - photo recue  vs  phrases decrivant le lieu   (similarite image-texte)
  score = (image + poids_texte * texte) / (1 + poids_texte)

Le statut (recognized / uncertain / unknown) vient de `abstention.decide` avec les seuils calibres.
"""

import io
import time
from pathlib import Path

import numpy as np
from PIL import Image

from .abstention import DEFAULT_THRESHOLDS_FILE, decide, load_thresholds
from .embedder import DEFAULT_MODEL, DEFAULT_PRETRAINED, ClipEmbedder
from .index import DEFAULT_INDEX_PATH, LandmarkIndex, references_signature
from .prompts import prompts_for
from .registry import LANDMARKS_DIR, LandmarkRegistry
from .schemas import LandmarkCandidate, RecognitionResult, Thresholds

TEXT_WEIGHT = 2.0  # choisi sur les photos de test (voir evaluation/vision/README.md)


class LandmarkRecognizer:
    def __init__(self, registry: LandmarkRegistry, index: LandmarkIndex, embedder, thresholds: Thresholds,
                 text_weight: float = TEXT_WEIGHT, k: int = 5):
        self.registry = registry
        self.index = index
        self.embedder = embedder
        self.thresholds = thresholds
        self.text_weight = text_weight
        self.k = k
        self.place_ids = index.place_ids
        self._text = self._build_text_matrix() if text_weight > 0 else None

    def _build_text_matrix(self) -> np.ndarray:
        rows = []
        for pid in self.place_ids:
            v = self.embedder.embed_text(prompts_for(self.registry.get(pid))).mean(axis=0)
            rows.append(v / np.linalg.norm(v))
        return np.stack(rows)

    # ------------------------------------------------------------------ scores
    def component_scores(self, vector: np.ndarray) -> tuple[np.ndarray, np.ndarray | None]:
        """Les deux scores avant melange, dans l'ordre de `place_ids` : (photos de reference, texte).

        Le second vaut None si le texte est desactive (poids 0). Sert au melange et a l'ablation.
        """
        image_scores = dict(self.index.search(vector, k=len(self.place_ids)))
        image = np.array([image_scores[p] for p in self.place_ids], dtype=np.float32)
        text = None if self._text is None else (self._text @ vector).astype(np.float32)
        return image, text

    def rank(self, vector: np.ndarray) -> list[tuple[str, float]]:
        """Tous les lieux, du meilleur au moins bon, avec leur score melange."""
        s, text = self.component_scores(vector)
        if text is not None:
            s = (s + self.text_weight * text) / (1 + self.text_weight)
        order = np.argsort(-s)
        return [(self.place_ids[i], float(s[i])) for i in order]

    # ------------------------------------------------------------------ reconnaissance
    def result_from_ranking(self, ranking: list[tuple[str, float]], lang: str = "en",
                            latency_ms: int = 0) -> RecognitionResult:
        top = ranking[: self.k]
        status = decide(top, self.thresholds)
        landmark = self.registry.get(top[0][0]) if status == "recognized" else None
        top_k = [LandmarkCandidate(id=i, name=self.registry.get(i).name_for(lang), score=round(s, 4))
                 for i, s in top]
        return RecognitionResult(status=status, landmark=landmark, top_k=top_k, thresholds=self.thresholds,
                                 latency_ms=latency_ms)

    def identify_image(self, image: Image.Image, lang: str = "en") -> RecognitionResult:
        start = time.perf_counter()
        ranking = self.rank(self.embedder.embed_image(image))
        return self.result_from_ranking(ranking, lang, int((time.perf_counter() - start) * 1000))

    def identify(self, image_bytes: bytes, lang: str = "en") -> RecognitionResult:
        """Photo au format JPEG, PNG ou WebP. Leve ValueError si les octets ne forment pas une image."""
        try:
            with Image.open(io.BytesIO(image_bytes)) as im:
                im.load()
                image = im.convert("RGB")
        except Exception as exc:
            raise ValueError(f"image illisible : {exc}") from exc
        return self.identify_image(image, lang)


def build_recognizer(config=None, embedder=None, index_path: Path | str = DEFAULT_INDEX_PATH,
                     thresholds_path: Path | str = DEFAULT_THRESHOLDS_FILE) -> LandmarkRecognizer:
    """Assemble le reconnaisseur : catalogue, index (reconstruit s'il manque ou s'il est perime), seuils.

    `config` (src/config.py) fournit CLIP_MODEL, CLIP_PRETRAINED et, a defaut de thresholds.json,
    LANDMARK_THRESHOLD_HI / _LO / LANDMARK_MARGIN. Tout est optionnel.
    """
    model = getattr(config, "CLIP_MODEL", None) or DEFAULT_MODEL
    pretrained = getattr(config, "CLIP_PRETRAINED", None) or DEFAULT_PRETRAINED
    registry = LandmarkRegistry.from_file()
    embedder = embedder or ClipEmbedder(model, pretrained)

    signature = references_signature(registry, model, pretrained)
    index = None
    if Path(index_path).exists():
        loaded = LandmarkIndex.load(index_path)
        if loaded.signature == signature:
            index = loaded
    if index is None:  # absent ou perime : on le reconstruit
        index = LandmarkIndex.build(registry, embedder, LANDMARKS_DIR, signature=signature)
        try:
            index.save(index_path)
        except OSError:
            pass  # systeme de fichiers en lecture seule : l'index reste en memoire

    thresholds = load_thresholds(thresholds_path) or Thresholds(
        hi=getattr(config, "LANDMARK_THRESHOLD_HI", 0.45),
        lo=getattr(config, "LANDMARK_THRESHOLD_LO", 0.40),
        margin=getattr(config, "LANDMARK_MARGIN", 0.03),
    )
    return LandmarkRecognizer(registry, index, embedder, thresholds)
