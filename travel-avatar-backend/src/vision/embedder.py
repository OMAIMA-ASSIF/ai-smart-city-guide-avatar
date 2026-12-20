"""Calcul des embeddings CLIP : une image (ou un texte) devient un vecteur normalise.

Le modele n'est charge qu'au premier usage : importer ce module est instantane et les tests
qui utilisent un faux embedder n'ont pas besoin de PyTorch.
"""

import os
from typing import Sequence

import numpy as np
from PIL import Image

DEFAULT_MODEL = os.getenv("CLIP_MODEL", "ViT-B-32")
DEFAULT_PRETRAINED = os.getenv("CLIP_PRETRAINED", "laion2b_s34b_b79k")


class ClipEmbedder:
    def __init__(
        self,
        model_name: str = DEFAULT_MODEL,
        pretrained: str = DEFAULT_PRETRAINED,
        device: str | None = None,
        batch_size: int = 16,
    ):
        self.model_name = model_name
        self.pretrained = pretrained
        self.batch_size = batch_size
        self._device = device
        self._model = None
        self._preprocess = None
        self._tokenizer = None

    # ------------------------------------------------------------------ chargement
    def _load(self) -> None:
        if self._model is not None:
            return
        import open_clip
        import torch

        device = self._device or ("cuda" if torch.cuda.is_available() else "cpu")
        model, _, preprocess = open_clip.create_model_and_transforms(self.model_name, pretrained=self.pretrained)
        self._model = model.eval().to(device)
        self._preprocess = preprocess
        self._tokenizer = open_clip.get_tokenizer(self.model_name)
        self._device = device

    @property
    def device(self) -> str:
        self._load()
        return self._device

    @property
    def dim(self) -> int:
        self._load()
        return int(self._model.visual.output_dim)

    # ------------------------------------------------------------------ embeddings
    def embed_images(self, images: Sequence[Image.Image]) -> np.ndarray:
        """Matrice (n, dim) float32, chaque ligne de norme 1."""
        self._load()
        import torch

        if len(images) == 0:
            return np.zeros((0, self.dim), dtype=np.float32)
        out = []
        for start in range(0, len(images), self.batch_size):
            chunk = images[start:start + self.batch_size]
            batch = torch.stack([self._preprocess(im.convert("RGB")) for im in chunk]).to(self._device)
            with torch.inference_mode():
                feats = self._model.encode_image(batch)
                feats = feats / feats.norm(dim=-1, keepdim=True)
            out.append(feats.cpu().numpy().astype(np.float32))
        return np.concatenate(out, axis=0)

    def embed_image(self, image: Image.Image) -> np.ndarray:
        """Vecteur (dim,) float32 de norme 1."""
        return self.embed_images([image])[0]

    def embed_text(self, texts: Sequence[str]) -> np.ndarray:
        """Matrice (n, dim) pour des phrases (utile pour comparer image et texte)."""
        self._load()
        import torch

        tokens = self._tokenizer(list(texts)).to(self._device)
        with torch.inference_mode():
            feats = self._model.encode_text(tokens)
            feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats.cpu().numpy().astype(np.float32)
