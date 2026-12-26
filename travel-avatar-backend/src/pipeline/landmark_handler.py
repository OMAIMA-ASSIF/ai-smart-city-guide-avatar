"""Traitement d'une photo recue pendant la conversation (Membre 1).

Branchement (par M5, dans le runner, sans modifier session_router.py) :

    from src.pipeline.landmark_handler import make_image_hook
    router.on_image_ready = make_image_hook(recognizer, send)

`send` est une coroutine `async def send(session, message, sentence)` fournie par le runner : elle envoie `message`
au client (data channel) s'il n'est pas None, puis fait dire `sentence` a l'avatar.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any, Awaitable, Callable, Optional

from ..vision.schemas import RecognitionResult
from .messages import Candidate, LandmarkRef, LandmarkResult, MessageType, Thresholds, make_message
from .session_context import SessionContext

LANGUAGES = ("fr", "en", "ar")

# Phrases PROVISOIRES : M2 les remplacera par pipeline/spoken_messages.py (phrases validees par langue).
_SPOKEN = {
    "fr": {
        "recognized": "Je reconnais {name} à {city}.",
        "uncertain": "Je ne suis pas sûr de ce lieu. Est-ce {options} ?",
        "unknown": "Je ne reconnais pas ce lieu. Essayez avec une autre photo, de face et bien éclairée.",
        "error": "Je n'arrive pas à lire cette image. Pouvez-vous réessayer avec une autre photo ?",
        "or": "ou",
    },
    "en": {
        "recognized": "I recognize {name} in {city}.",
        "uncertain": "I'm not sure about this place. Is it {options}?",
        "unknown": "I don't recognize this place. Try another photo, facing it and well lit.",
        "error": "I can't read this image. Could you try again with another photo?",
        "or": "or",
    },
    "ar": {
        "recognized": "أتعرف على {name} في {city}.",
        "uncertain": "لست متأكدا من هذا المكان. هل هو {options}؟",
        "unknown": "لا أتعرف على هذا المكان. جرب صورة أخرى من الأمام وبإضاءة جيدة.",
        "error": "لا أستطيع قراءة هذه الصورة. هل يمكنك المحاولة بصورة أخرى؟",
        "or": "أو",
    },
}


def city_display_name(city_id: str) -> str:
    """'marrakech' -> 'Marrakech'. Le catalogue ne contient pas de nom d'affichage des villes."""
    return city_id.replace("-", " ").title()


def to_landmark_result(result: RecognitionResult, image_id: Optional[str] = None) -> LandmarkResult:
    """Convertit le resultat du reconnaisseur vers le contrat `LandmarkResult` (docs/CONTRACTS.md)."""
    landmark = None
    if result.landmark is not None:
        lm = result.landmark
        landmark = LandmarkRef(id=lm.id, name=lm.name.en, city=city_display_name(lm.city_id), lat=lm.lat, lng=lm.lng)
        if result.top_k:  # meme langue que les candidats
            landmark.name = result.top_k[0].name
    return LandmarkResult(
        status=result.status,
        landmark=landmark,
        top_k=[Candidate(id=c.id, name=c.name, score=c.score) for c in result.top_k],
        thresholds=Thresholds(**result.thresholds.model_dump()),
        latency_ms=result.latency_ms,
        image_id=image_id,
    )


def spoken_sentence(result: LandmarkResult, lang: str) -> str:
    texts = _SPOKEN.get(lang, _SPOKEN["en"])
    if result.status == "recognized" and result.landmark is not None:
        return texts["recognized"].format(name=result.landmark.name, city=result.landmark.city)
    if result.status == "uncertain" and result.top_k:
        names = [c.name for c in result.top_k[:3]]
        options = names[0] if len(names) == 1 else ", ".join(names[:-1]) + f" {texts['or']} {names[-1]}"
        return texts["uncertain"].format(options=options)
    return texts["unknown"]


def error_sentence(lang: str) -> str:
    return _SPOKEN.get(lang, _SPOKEN["en"])["error"]


async def handle_image(image_bytes: bytes, session: SessionContext, recognizer,
                       lang: Optional[str] = None,
                       image_id: Optional[str] = None) -> tuple[Optional[dict[str, Any]], str]:
    """Reconnait le lieu de la photo, l'enregistre dans la session et prepare la reponse.

    Renvoie (message `landmark_result` pour le client, phrase pour l'avatar). Si l'image est illisible,
    le message est None et la phrase demande de reessayer ; `session.landmark` est alors vide.
    """
    lang = lang if lang in LANGUAGES else (session.language if session.language in LANGUAGES else "en")
    image_id = image_id or f"img-{uuid.uuid4().hex[:8]}"
    try:
        result = await asyncio.to_thread(recognizer.identify, image_bytes, lang)  # CPU : hors de la boucle asyncio
    except ValueError:
        session.landmark = None
        return None, error_sentence(lang)
    contract = to_landmark_result(result, image_id)
    session.landmark = contract.model_dump(mode="json")  # lu par M2 via session.landmark_hint()
    return make_message(MessageType.LANDMARK_RESULT, contract), spoken_sentence(contract, lang)


Send = Callable[[SessionContext, Optional[dict[str, Any]], str], Awaitable[None]]


def make_image_hook(recognizer, send: Send):
    """Cree le crochet `router.on_image_ready` : async (image_bytes, session[, image_id])."""

    async def hook(image_bytes: bytes, session: SessionContext, image_id: str | None = None) -> None:
        message, sentence = await handle_image(image_bytes, session, recognizer, image_id=image_id)
        await send(session, message, sentence)

    return hook
