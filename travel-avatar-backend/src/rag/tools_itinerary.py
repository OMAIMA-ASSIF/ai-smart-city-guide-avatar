"""Itinerary planning and nearby place search for the conversational agent."""

import json
import unicodedata
from datetime import date
from functools import lru_cache
from typing import Annotated
from urllib.error import URLError
from urllib.request import Request, urlopen

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool
from pydantic import Field

from src.config import config as settings
from src.pipeline.messages import MessageType, Preferences, StartPoint
from src.pipeline.session_context import sessions
from src.pipeline.tool_events import register_tool_event
from src.planner import build_planner
from src.planner.distance import great_circle_metres
from src.planner.models import Itinerary


@lru_cache(maxsize=1)
def _planner():
    return build_planner(settings)


class PlanInput(Preferences):
    # Omitted values come from the session; Preferences validates the merged request.
    city_ids: list[str] | None = None


@tool(response_format="content_and_artifact")
def plan_itinerary(config: RunnableConfig, preferences: PlanInput | None = None, start_date: date | None = None):
    """Calculate a Moroccan itinerary. Supply city_ids or use saved session preferences.
    Supply only requested preference changes. Report visits in the returned order.
    """
    session_id = config.get("configurable", {}).get("thread_id")
    session = sessions.get(session_id)
    if session is None:
        raise ValueError("No active itinerary session")
    overrides = preferences.model_dump(exclude_unset=True) if preferences else {}
    values = dict(session.preferences or {"language": session.language})
    if "accessibility" in overrides:
        values["accessibility"] = {
            **values.get("accessibility", {}),
            **overrides.pop("accessibility"),
        }
    prefs = Preferences.model_validate({**values, **overrides})
    trip = _planner().plan(prefs, start_date=start_date)
    artifact = trip.model_dump(mode="json")
    summary = {
        "days": [{"city_id": day.city_id, "stops": [s.poi.name for s in day.steps]} for day in trip.days],
        "warnings": trip.warnings,
    }
    session.preferences = prefs.model_dump(mode="json")
    session.itinerary = artifact
    session.step_index = 0
    return json.dumps(summary, ensure_ascii=False), artifact


def _itinerary_event(result):
    itinerary = (Itinerary.model_validate_json(result) if isinstance(result, (str, bytes))
                 else Itinerary.model_validate(result))
    return [{"type": MessageType.ITINERARY_DATA, **itinerary.model_dump(mode="json")}]


def _words(value):
    plain = unicodedata.normalize("NFKD", value.casefold())
    return "".join(c for c in plain if not unicodedata.combining(c)).replace("-", " ").split()


def _google_places(query, center, radius, category):
    text = " ".join(filter(None, (query, category)))
    payload = {"textQuery": text, "pageSize": 10,
               "locationBias": {"circle": {"center": {"latitude": center.lat, "longitude": center.lng},
                                           "radius": radius}}}
    request = Request("https://places.googleapis.com/v1/places:searchText",
                      data=json.dumps(payload).encode(), headers={
                          "Content-Type": "application/json", "X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY,
                          "X-Goog-FieldMask": "places.id,places.displayName,places.location",
                      })
    with urlopen(request, timeout=5) as response:
        places = json.load(response).get("places", [])
    results = []
    for p in places:
        point = StartPoint(lat=p["location"]["latitude"], lng=p["location"]["longitude"])
        metres = great_circle_metres(center, point)
        if metres <= radius:
            results.append({"id": p["id"], "name": p["displayName"]["text"], "lat": point.lat,
                            "lng": point.lng, "distance_m": round(metres), "source": "google_places"})
    return sorted(results, key=lambda p: (p["distance_m"], p["id"]))[:5]


@tool
def find_places(query: str, lat: Annotated[float, Field(ge=-90, le=90)],
                lng: Annotated[float, Field(ge=-180, le=180)], category: str = "",
                radius_m: Annotated[int, Field(gt=0, le=50000)] = 5000) -> dict:
    """Find nearby places by name, city, interest or category. Search the local catalog first."""
    center = StartPoint(lat=lat, lng=lng)
    terms = set(_words(query))
    category_terms = set(_words(category))
    if not (terms or category_terms):
        raise ValueError("Specify a place, interest or category")
    results = []
    for poi in _planner().repo.pois.values():
        tags = set(_words(" ".join(poi.categories + poi.tags)))
        words = tags | set(_words(f"{poi.id} {poi.name} {poi.city_id}"))
        if not terms <= words or not category_terms <= tags:
            continue
        metres = great_circle_metres(center, poi)
        if metres <= radius_m:
            results.append({"id": poi.id, "name": poi.name, "lat": poi.lat, "lng": poi.lng,
                            "category": poi.categories[0], "distance_m": round(metres), "source": "catalog"})
    if results:
        return {"items": sorted(results, key=lambda p: (p["distance_m"], p["id"]))[:5]}
    try:
        return {"items": _google_places(query, center, radius_m, category)}
    except (URLError, OSError, ValueError, KeyError):
        return {"items": [], "warning": "Google Places unavailable; no matching local places."}


register_tool_event("plan_itinerary", _itinerary_event)


def get_itinerary_tools():
    return [plan_itinerary, find_places]
