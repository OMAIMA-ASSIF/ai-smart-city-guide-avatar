"""Reconnaissance de lieux (Membre 1).

POST /api/landmark/identify : une photo en entree, un `LandmarkResult` en sortie (docs/CONTRACTS.md).
  - image brute, avec `Content-Type: image/jpeg`, `image/png` ou `image/webp` ;
  - ou JSON `{"image": "<base64 ou data URL>"}`.
  Parametres facultatifs : `lang` (fr, en, ar ; defaut en) et `image_id`.
  Erreurs : 400 (image illisible ou requete invalide), 413 (trop lourde), 415 (type refuse).

Tant que le reconnaisseur n'est pas branche (`app.state.recognizer`, cree par main.py), l'endpoint renvoie la
fixture comme avant : l'interface peut continuer a se developper. MOCK_MODULES=landmark force la fixture.
"""

import base64
import binascii
import io
import json
import os
from functools import lru_cache

from fastapi import APIRouter, HTTPException, Request
from PIL import Image
from starlette.concurrency import run_in_threadpool

from ..pipeline.landmark_handler import LANGUAGES, to_landmark_result
from ..vision.registry import LandmarkRegistry
from ._fixtures import load_fixture, mocked_modules, require_mock

router = APIRouter(prefix="/api/landmark", tags=["landmark"])

STATUSES = ("recognized", "uncertain", "unknown")
MAX_IMAGE_BYTES = 8 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}  # type reel de l'image, verifie apres decodage
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/json"}


def _forced_mock() -> bool:
    """MOCK_MODULES defini explicitement et contenant 'landmark'."""
    return os.getenv("MOCK_MODULES") is not None and "landmark" in mocked_modules()


async def _read_image(request: Request) -> tuple[bytes, str | None]:
    """Octets de l'image (et image_id eventuel du JSON), apres controle du type et de la taille."""
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(415, "Type non supporte : envoyer image/jpeg, image/png, image/webp ou du JSON")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_IMAGE_BYTES * 4 // 3 + 1024:
        raise HTTPException(413, f"Image trop lourde (maximum {MAX_IMAGE_BYTES // (1024 * 1024)} Mo)")
    body = await request.body()
    if not body:
        raise HTTPException(400, "Corps de requete vide")

    image_id = None
    if content_type == "application/json":
        try:
            payload = json.loads(body)
            encoded = payload["image"]
            image_id = payload.get("image_id")
            if encoded.startswith("data:") and "," in encoded:
                encoded = encoded.split(",", 1)[1]
            data = base64.b64decode(encoded, validate=True)
        except (ValueError, KeyError, TypeError, AttributeError, binascii.Error):
            raise HTTPException(400, 'JSON attendu : {"image": "<base64>"}') from None
    else:
        data = body

    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, f"Image trop lourde (maximum {MAX_IMAGE_BYTES // (1024 * 1024)} Mo)")
    try:
        with Image.open(io.BytesIO(data)) as im:
            fmt = im.format
            im.verify()
    except Exception:
        raise HTTPException(400, "Image illisible") from None
    if fmt not in ALLOWED_FORMATS:
        raise HTTPException(415, f"Format d'image non supporte ({fmt}) : JPEG, PNG ou WebP")
    return data, image_id


@router.post("/identify")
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
