"""Validation des images uploadees (M5).

- taille maximale (MAX_UPLOAD_MB) ;
- type reel verifie apres decodage : JPEG, PNG ou WebP uniquement ;
- metadonnees EXIF retirees (et orientation appliquee avant suppression).

L'image nettoyee est celle transmise au reconnaisseur : ni le nom de fichier ni les
octets d'origine ne sont conserves.
"""

from __future__ import annotations

import base64
import binascii
import io
import json

from fastapi import Request
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from ..config import config

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/json"}


class UploadError(ValueError):
    """Erreur d'upload convertie en HTTPException par le routeur."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _max_bytes(max_bytes: int | None) -> int:
    if max_bytes is None:
        return config.MAX_UPLOAD_MB * 1024 * 1024
    return max_bytes


def _too_heavy(max_bytes: int) -> UploadError:
    return UploadError(413, f"Image trop lourde (maximum {max_bytes // (1024 * 1024)} Mo)")


def sanitize_image(data: bytes, *, max_bytes: int | None = None) -> tuple[bytes, str]:
    """Valide une image et renvoie ses octets re-encodes sans EXIF, avec son format reel."""
    limit = _max_bytes(max_bytes)
    if len(data) > limit:
        raise _too_heavy(limit)
    if not data:
        raise UploadError(400, "Corps de requete vide")

    try:
        with Image.open(io.BytesIO(data)) as probe:
            fmt = probe.format
            if fmt not in ALLOWED_FORMATS:
                raise UploadError(
                    415,
                    f"Format d'image non supporte ({fmt}) : JPEG, PNG ou WebP",
                )
            probe.verify()
    except UploadError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise UploadError(400, "Image illisible") from None

    try:
        with Image.open(io.BytesIO(data)) as opened:
            if opened.format not in ALLOWED_FORMATS:
                raise UploadError(
                    415,
                    f"Format d'image non supporte ({opened.format}) : JPEG, PNG ou WebP",
                )
            opened.load()
            # Applique l'orientation EXIF avant de supprimer toutes les metadonnees.
            image = ImageOps.exif_transpose(opened).copy()
            image.info.clear()
            if fmt == "JPEG":
                image = image.convert("RGB")
                output = io.BytesIO()
                image.save(output, format="JPEG", quality=92, optimize=True)
            elif fmt == "PNG":
                if image.mode not in ("RGB", "RGBA", "L", "LA"):
                    image = image.convert("RGBA")
                output = io.BytesIO()
                image.save(output, format="PNG", optimize=True)
            else:
                if image.mode not in ("RGB", "RGBA"):
                    image = image.convert("RGBA")
                output = io.BytesIO()
                image.save(output, format="WEBP", quality=90, method=4)
    except UploadError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise UploadError(400, "Image illisible") from None

    return output.getvalue(), fmt


def _decode_json_image(body: bytes) -> tuple[bytes, str | None]:
    try:
        payload = json.loads(body)
        encoded = payload["image"]
        image_id = payload.get("image_id")
        if not isinstance(encoded, str):
            raise TypeError
        if encoded.startswith("data:") and "," in encoded:
            encoded = encoded.split(",", 1)[1]
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, KeyError, TypeError, AttributeError, binascii.Error):
        raise UploadError(400, 'JSON attendu : {"image": "<base64>"}') from None
    if image_id is not None and not isinstance(image_id, str):
        image_id = str(image_id)
    return data, image_id


async def read_image(request: Request, *, max_bytes: int | None = None) -> tuple[bytes, str | None]:
    """Lit le corps de la requete, controle type/taille et renvoie l'image nettoyee."""
    limit = _max_bytes(max_bytes)
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise UploadError(
            415,
            "Type non supporte : envoyer image/jpeg, image/png, image/webp ou du JSON",
        )
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit * 4 // 3 + 1024:
        raise _too_heavy(limit)

    body = await request.body()
    if not body:
        raise UploadError(400, "Corps de requete vide")

    image_id = None
    if content_type == "application/json":
        data, image_id = _decode_json_image(body)
    else:
        data = body

    if len(data) > limit:
        raise _too_heavy(limit)
    sanitized, _fmt = await run_in_threadpool(sanitize_image, data, max_bytes=limit)
    return sanitized, image_id
