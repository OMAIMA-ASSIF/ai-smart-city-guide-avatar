"""STUB (M5, sprint 0) : renvoie les fixtures. M3 remplace ce fichier par la vraie implementation."""

from typing import Optional

from fastapi import APIRouter, Request

from ._fixtures import load_fixture, require_mock

router = APIRouter(prefix="/api", tags=["itinerary"])


@router.post("/itinerary")
async def plan_itinerary(request: Request):
    """Ignore les preferences et renvoie l'itineraire d'exemple."""
    require_mock("itinerary")
    return load_fixture("itinerary.sample")


@router.get("/pois")
async def list_pois(city_id: Optional[str] = None, tag: Optional[str] = None):
    require_mock("itinerary")
    data = load_fixture("itinerary.sample")
    return {"items": [step["poi"] for day in data["days"] for step in day["steps"]]}


@router.get("/route")
async def get_route():
    require_mock("itinerary")
    return load_fixture("itinerary.sample")["geojson"]
