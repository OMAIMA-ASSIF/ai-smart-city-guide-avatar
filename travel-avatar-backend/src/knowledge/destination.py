"""Canonical destination IDs shared by voice and standalone knowledge search."""

import json
import re
import unicodedata
from contextvars import ContextVar
from pathlib import Path


def _normalize(text: str) -> str:
    return "".join(
        char for char in unicodedata.normalize("NFKD", text.casefold())
        if not unicodedata.combining(char) and char != "ـ"
    )


_catalog = Path(__file__).resolve().parents[2] / "data" / "planner" / "cities.json"
_aliases = {
    _normalize(name): city["id"]
    for city in json.loads(_catalog.read_text(encoding="utf-8"))
    for name in (city["id"], *city["name"].values())
}
_aliases.update({
    "marrakesh": "marrakech", "كازابلانكا": "casablanca",
    "essaouira": "essaouira", "الصويرة": "essaouira",
    "ouarzazate": "ouarzazate", "ورزازات": "ouarzazate",
    "azilal": "azilal", "ازيلال": "azilal",
    "tangier": "tangier", "tanger": "tangier", "طنجة": "tangier",
    "agadir": "agadir", "اكادير": "agadir", "اغادير": "agadir",
})
_pattern = re.compile(
    r"(?<!\w)(" + "|".join(map(re.escape, sorted(_aliases, key=len, reverse=True))) + r")(?!\w)"
)
_overview = re.compile(
    r"(?:(?:now )?(?:please )?tell me about|parle(?:z)?[ -]moi (?:maintenant )?de"
    r"|حدثني (?:الان )?عن)\s+(?:the city of\s+)?(?P<city>.+?)\s*[.!؟?]*"
)

active_destinations: ContextVar[tuple[str, ...]] = ContextVar("active_destinations", default=())


def destinations_in(text: str) -> tuple[str, ...]:
    return tuple(dict.fromkeys(_aliases[match[0]] for match in _pattern.finditer(_normalize(text))))


def is_city_overview(text: str) -> bool:
    match = _overview.fullmatch(_normalize(text).strip())
    return bool(match and match["city"] in _aliases)
