"""Registre des lieux reconnaissables : charge et valide data/landmarks/landmarks.json."""

import json
from pathlib import Path
from typing import Iterator

from pydantic import ValidationError

from .schemas import Landmark

# Chemin calcule depuis ce fichier (et non relatif au dossier d'execution) : fonctionne en Docker.
LANDMARKS_DIR = Path(__file__).resolve().parents[2] / "data" / "landmarks"
DEFAULT_LANDMARKS_FILE = LANDMARKS_DIR / "landmarks.json"


class RegistryError(ValueError):
    """Le fichier de lieux est invalide (doublon, image manquante, JSON mal forme...)."""


def load_landmarks(
    path: Path | str = DEFAULT_LANDMARKS_FILE, *, check_files: bool = True
) -> dict[str, Landmark]:
    """Lit le fichier JSON et renvoie {id: Landmark}. Leve RegistryError si invalide.

    check_files : verifie que chaque image de reference existe (chemins relatifs au dossier du fichier).
    """
    path = Path(path)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise RegistryError(f"fichier introuvable : {path}") from exc
    except json.JSONDecodeError as exc:
        raise RegistryError(f"JSON invalide dans {path} : {exc}") from exc

    if not isinstance(raw, list):
        raise RegistryError(f"{path} doit contenir une liste de lieux")

    landmarks: dict[str, Landmark] = {}
    for i, entry in enumerate(raw):
        try:
            landmark = Landmark.model_validate(entry)
        except ValidationError as exc:
            raise RegistryError(f"entree n°{i} invalide : {exc}") from exc
        if landmark.id in landmarks:
            raise RegistryError(f"identifiant en double : {landmark.id}")
        if check_files:
            for rel in landmark.ref_images:
                if not (path.parent / rel).is_file():
                    raise RegistryError(f"image introuvable pour {landmark.id} : {rel}")
        landmarks[landmark.id] = landmark
    return landmarks


class LandmarkRegistry:
    def __init__(self, landmarks: dict[str, Landmark]):
        self._landmarks = landmarks

    @classmethod
    def from_file(
        cls, path: Path | str = DEFAULT_LANDMARKS_FILE, *, check_files: bool = True
    ) -> "LandmarkRegistry":
        return cls(load_landmarks(path, check_files=check_files))

    def get(self, landmark_id: str) -> Landmark:
        try:
            return self._landmarks[landmark_id]
        except KeyError:
            raise KeyError(f"lieu inconnu : {landmark_id}") from None

    def __contains__(self, landmark_id: str) -> bool:
        return landmark_id in self._landmarks

    def __len__(self) -> int:
        return len(self._landmarks)

    def __iter__(self) -> Iterator[Landmark]:
        return iter(self._landmarks.values())

    def ids(self) -> list[str]:
        return list(self._landmarks)
