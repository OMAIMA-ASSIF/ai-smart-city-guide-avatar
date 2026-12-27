"""Aiguille les messages du client (data channel) vers le bon traitement.

runner.py appelle `await router.route(message, session)` pour image_chunk, preferences et
step_control, et ne garde que l'assemblage du pipeline.

Les modules des autres membres se branchent en renseignant un crochet, sans modifier ce fichier :
    router.on_image_ready = landmark_handler.handle_image      # M1 : async (image_bytes, session)
    router.on_step_control = narrator.handle_control           # M3 : async (control, session)
    router.on_preferences = ...                                # optionnel : async (prefs, session)
"""

from __future__ import annotations

import inspect
from typing import Any, Awaitable, Callable, Optional

from loguru import logger
from pydantic import ValidationError

from .image_assembler import ImageAssembler
from .messages import ImageChunk, MessageType, Preferences, StepControl
from .session_context import SessionContext

Hook = Callable[..., Awaitable[None]]
Handler = Callable[[dict[str, Any], SessionContext], Awaitable[None]]


class SessionRouter:
    def __init__(self, assembler: Optional[ImageAssembler] = None) -> None:
        self.assembler = assembler or ImageAssembler()
        self.on_image_ready: Optional[Hook] = None
        self.on_preferences: Optional[Hook] = None
        self.on_step_control: Optional[Hook] = None
        self._handlers: dict[str, Handler] = {
            MessageType.IMAGE_CHUNK: self._handle_image_chunk,
            MessageType.PREFERENCES: self._handle_preferences,
            MessageType.STEP_CONTROL: self._handle_step_control,
        }

    def register(self, msg_type: str, handler: Handler) -> None:
        """Ajoute ou remplace le traitement d'un type de message."""
        self._handlers[msg_type] = handler

    async def route(self, message: dict[str, Any], session: SessionContext) -> bool:
        """Renvoie True si le type est connu (meme si le contenu est invalide), False sinon."""
        handler = self._handlers.get(message.get("type", ""))
        if handler is None:
            logger.debug(f"Message ignore (type inconnu) : {message.get('type')}")
            return False
        try:
            await handler(message, session)
        except Exception as exc:
            logger.error(f"Erreur de traitement du message {message.get('type')} : {exc}")
        return True

    # ------------------------------------------------------------------ handlers par defaut
    async def _handle_image_chunk(self, message: dict[str, Any], session: SessionContext) -> None:
        try:
            chunk = ImageChunk.model_validate(message)
        except ValidationError as exc:
            logger.warning(f"image_chunk invalide : {exc.errors()[0]['msg']}")
            return
        # Compatibilite avec l'ancien client qui n'envoie ni session_id ni image_id
        session_id = chunk.session_id or session.session_id
        image_id = chunk.image_id or f"legacy-{chunk.total}"
        logger.info(f"Morceau {chunk.index + 1}/{chunk.total} (session {session_id})")
        try:
            image = self.assembler.add_chunk(session_id, image_id, chunk.index, chunk.total, chunk.chunk)
        except ValueError as exc:
            logger.warning(f"Image rejetee : {exc}")
            return
        if image is None:
            return
        logger.info(f"Image complete : {len(image)} octets")
        if self.on_image_ready:
            await self._call_image_hook(image, session, image_id)
        else:
            logger.warning("Aucun crochet on_image_ready branche (M1 : landmark_handler)")

    async def _call_image_hook(self, image: bytes, session: SessionContext, image_id: str) -> None:
        hook = self.on_image_ready
        try:
            params = inspect.signature(hook).parameters
            accepts_image_id = "image_id" in params or any(
                p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values()
            )
        except (TypeError, ValueError):
            accepts_image_id = False
        if accepts_image_id:
            await hook(image, session, image_id=image_id)
        else:  # crochets 2 arguments deja branches (compatibilite)
            await hook(image, session)

    async def _handle_preferences(self, message: dict[str, Any], session: SessionContext) -> None:
        payload = {k: v for k, v in message.items() if k != "type"}
        try:
            prefs = Preferences.model_validate(payload)
        except ValidationError as exc:
            logger.warning(f"preferences invalides : {exc.errors()[0]['msg']}")
            return
        session.preferences = prefs.model_dump(mode="json")
        session.language = prefs.language
        if self.on_preferences:
            await self.on_preferences(prefs, session)

    async def _handle_step_control(self, message: dict[str, Any], session: SessionContext) -> None:
        payload = {k: v for k, v in message.items() if k != "type"}
        try:
            control = StepControl.model_validate(payload)
        except ValidationError as exc:
            logger.warning(f"step_control invalide : {exc.errors()[0]['msg']}")
            return
        if self.on_step_control is None:
            if control.action == "goto" and control.index is not None:
                session.step_index = control.index
            logger.warning("Aucun crochet on_step_control branche (M3 : itinerary_narrator)")
            return
        accepted = await self.on_step_control(control, session)
        if accepted is not False and control.action == "goto" and control.index is not None:
            session.step_index = control.index


# Instance partagee, creee une fois et utilisee par runner.py
router = SessionRouter()
