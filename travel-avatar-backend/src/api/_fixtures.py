"""Charge les fixtures JSON de docs/fixtures/ et gere le mode simule (MOCK_MODULES).

Tant qu'un module n'est pas termine, son endpoint renvoie la fixture : l'interface (M4) et les
autres membres avancent sans attendre. Quand un module est reel, son proprietaire retire son nom
de DEFAULT_MOCKED. Variable d'environnement MOCK_MODULES="landmark,knowledge" pour forcer
une liste (chaine vide = rien de simule).
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import HTTPException

DEFAULT_MOCKED = {"landmark", "knowledge", "itinerary"}

_BACKEND_DIR = Path(__file__).resolve().parents[2]  # travel-avatar-backend/
_CANDIDATES = [
    _BACKEND_DIR.parent / "docs" / "fixtures",  # depuis le depot
    _BACKEND_DIR / "data" / "fixtures",  # image Docker qui ne copie que le backend
]


def fixtures_dir() -> Path:
    override = os.getenv("FIXTURES_DIR")
    if override:
        return Path(override)
    for path in _CANDIDATES:
        if path.is_dir():
            return path
    raise FileNotFoundError("Dossier docs/fixtures introuvable (definir FIXTURES_DIR)")


@lru_cache(maxsize=None)
def _read(name: str) -> str:
    return (fixtures_dir() / f"{name}.json").read_text(encoding="utf-8")


def load_fixture(name: str) -> Any:
    """Ex. load_fixture('itinerary.sample') -> contenu de docs/fixtures/itinerary.sample.json"""
    return json.loads(_read(name))


def mocked_modules() -> set[str]:
    raw = os.getenv("MOCK_MODULES")
    if raw is None:
        return set(DEFAULT_MOCKED)
    return {m.strip() for m in raw.split(",") if m.strip()}


def require_mock(module: str) -> None:
    if module not in mocked_modules():
        raise HTTPException(status_code=501, detail=f"Module '{module}' pas encore implemente")
