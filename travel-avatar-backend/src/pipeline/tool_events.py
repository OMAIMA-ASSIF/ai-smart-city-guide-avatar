"""Registre : nom d'un outil de l'agent -> messages a envoyer au client.

Chaque module enregistre son outil depuis SON fichier, sans toucher au processeur :
    from src.pipeline.tool_events import register_tool_event
    register_tool_event("plan_itinerary", mon_handler)

Un handler recoit le resultat de l'outil (str JSON, dict ou list) et renvoie la liste des
messages (dict avec un champ `type`, voir messages.py) a envoyer au client.

Branchement dans langgraph_processor.py (sprint 2, M5) :
    for message in dispatch(chunk.name, chunk.content):
        await self.push_frame(OutputTransportMessageFrame(message=message))
"""

from __future__ import annotations

import json
from typing import Any, Callable

from loguru import logger

from .messages import MessageType

ToolEventHandler = Callable[[Any], list[dict[str, Any]]]

_HANDLERS: dict[str, ToolEventHandler] = {}


def register_tool_event(tool_name: str, handler: ToolEventHandler) -> None:
    _HANDLERS[tool_name] = handler


def dispatch(tool_name: str, result: Any) -> list[dict[str, Any]]:
    """Messages a envoyer pour ce resultat d'outil ; liste vide si rien n'est enregistre."""
    handler = _HANDLERS.get(tool_name)
    if handler is None:
        return []
    try:
        return handler(result) or []
    except Exception as exc:  # un handler defaillant ne doit jamais couper la conversation
        logger.error(f"tool_event {tool_name} en erreur : {exc}")
        return []


def registered_tools() -> list[str]:
    return sorted(_HANDLERS)


def _geocode_handler(result: Any) -> list[dict[str, Any]]:
    """Comportement actuel de la base (langgraph_processor._stream_response), conserve."""
    if isinstance(result, (str, bytes)):
        result = json.loads(result)
    locations = result if isinstance(result, list) else [result]
    expected = {"lat", "lng", "name", "desc"}
    valid = [loc for loc in locations if isinstance(loc, dict) and expected.issubset(loc.keys())]
    if not valid:
        return []
    return [{"type": MessageType.GEOCODE_DATA, "locations": valid}]


register_tool_event("geocode_locations", _geocode_handler)
