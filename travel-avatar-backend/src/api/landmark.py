"""Reconnaissance de lieux (Membre 1).

POST /api/landmark/identify : une photo en entree, un `LandmarkResult` en sortie (docs/CONTRACTS.md).
  - image brute, avec `Content-Type: image/jpeg`, `image/png` ou `image/webp` ;
  - ou JSON `{"image": "<base64 ou data URL>"}`.
  Parametres facultatifs : `lang` (fr, en, ar ; defaut en) et `image_id`.
  Erreurs : 400 (image illisible ou requete invalide), 413 (trop lourde), 415 (type refuse).

Tant que le reconnaisseur n'est pas branche (`app.state.recognizer`, cree par main.py), l'endpoint renvoie la
fixture comme avant : l'interface peut continuer a se developper. MOCK_MODULES=landmark force la fixture.
"""

import os
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from ..config import config
from ..pipeline.landmark_handler import LANGUAGES, to_landmark_result
from ..security.rate_limit import rate_limit_landmark
from ..security.uploads import UploadError, read_image
from ..vision.registry import LandmarkRegistry
from ._fixtures import load_fixture, mocked_modules, require_mock

router = APIRouter(prefix="/api/landmark", tags=["landmark"])

STATUSES = ("recognized", "uncertain", "unknown")
MAX_IMAGE_BYTES = config.MAX_UPLOAD_MB * 1024 * 1024


def _forced_mock() -> bool:
    """MOCK_MODULES defini explicitement et contenant 'landmark'."""
    return os.getenv("MOCK_MODULES") is not None and "landmark" in mocked_modules()


async def _read_image(request: Request) -> tuple[bytes, str | None]:
    """Octets de l'image (et image_id eventuel du JSON), apres controle du type, de la taille
    et suppression des metadonnees EXIF (voir security/uploads.py)."""
    try:
        return await read_image(request, max_bytes=MAX_IMAGE_BYTES)
    except UploadError as exc:
        raise HTTPException(exc.status_code, exc.detail) from None


@router.post("/identify", dependencies=[Depends(rate_limit_landmark)])
async def identify(request: Request, status: str = "recognized", lang: str = "en", image_id: str | None = None):
    """`status` ne sert qu'au mode simule : il choisit la fixture (utile pour tester l'interface)."""
    if lang not in LANGUAGES:
        raise HTTPException(400, f"lang doit etre dans {LANGUAGES}")
    recognizer = getattr(request.app.state, "recognizer", None)

    if recognizer is None or _forced_mock():
        require_mock("landmark")
        if status not in STATUSES:
            raise HTTPException(status_code=400, detail=f"status doit etre dans {STATUSES}")
        return load_fixture(f"landmark_result.{status}")

    data, body_image_id = await _read_image(request)
    result = await run_in_threadpool(recognizer.identify, data, lang)
    return to_landmark_result(result, image_id or body_image_id)


@lru_cache(maxsize=1)
def _registry() -> LandmarkRegistry:
    return LandmarkRegistry.from_file()


def _summary(lm) -> dict:
    return {"id": lm.id, "name": lm.name.model_dump(), "city_id": lm.city_id, "lat": lm.lat, "lng": lm.lng,
            "type": lm.type}


@router.get("")
async def list_landmarks():
    """Les lieux reconnaissables (catalogue)."""
    return {"items": [_summary(lm) for lm in _registry()]}


@router.get("/{landmark_id}")
async def get_landmark(landmark_id: str):
    try:
        lm = _registry().get(landmark_id)
    except KeyError:
        raise HTTPException(404, f"Lieu inconnu : {landmark_id}") from None
    return {**_summary(lm), "aliases": lm.aliases, "wikidata_id": lm.wikidata_id}
