"""M3 planner endpoints. Explicit demo mode preserves the original fixtures."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from src.planner.models import Itinerary, Preferences
from ._fixtures import load_fixture, mocked_modules
from .deps import get_planner

router = APIRouter(prefix="/api", tags=["itinerary"])


def planner_or_fixture(request: Request):
    if "itinerary" in mocked_modules():
        return None
    return get_planner(request)


@router.post("/itinerary", response_model=Itinerary)
def plan_itinerary(prefs: Preferences, start_date: date | None = None, planner=Depends(planner_or_fixture)):
    if planner is None:
        return load_fixture("itinerary.sample")
    try:
        return planner.plan(prefs, start_date=start_date)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/pois")
def list_pois(city_id: str | None = None, tag: str | None = None, planner=Depends(planner_or_fixture)):
    if planner is None:
        data = load_fixture("itinerary.sample")
        return {"items": [step["poi"] for day in data["days"] for step in day["steps"]]}
    if city_id is not None and city_id not in planner.repo.cities:
        raise HTTPException(404, "Ville inconnue")
    pois = planner.repo.by_city(city_id) if city_id else planner.repo.pois.values()
    return {"items": [dict(p.model_dump(), category=p.categories[0]) for p in pois if not tag or tag in p.tags]}


@router.get("/route")
def get_route(origin: str | None = Query(None, alias="from"),
              destination: str | None = Query(None, alias="to"),
              mode: Literal["walk", "car", "taxi", "mixed"] = "walk", planner=Depends(planner_or_fixture)):
    if planner is None:
        return load_fixture("itinerary.sample")["geojson"]
    if not origin or not destination:
        raise HTTPException(422, "Les parametres from et to sont requis")
    try:
        return planner.route(origin, destination, mode)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
