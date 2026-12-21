import json
from datetime import date
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.api.itinerary import router
from src.config import config
from src.planner import build_planner
from src.planner.models import Itinerary, Preferences

SCENARIOS = Path(__file__).resolve().parents[2] / "evaluation/planner/scenarios.json"


@pytest.fixture
def planner():
    return build_planner(config)


@pytest.fixture
def client(planner, monkeypatch):
    monkeypatch.setenv("MOCK_MODULES", "landmark,knowledge")
    app = FastAPI()
    app.state.planner = planner
    app.include_router(router)
    return TestClient(app)


@pytest.mark.parametrize("scenario", json.loads(SCENARIOS.read_text()), ids=lambda s: s["id"])
def test_scenarios(planner, scenario):
    prefs = Preferences(**scenario["preferences"])
    trip = planner.plan(prefs, start_date=date(2026, 12, 22))
    steps = [s for day in trip.days for s in day.steps]
    assert len(trip.days) == prefs.days
    assert {day.city_id for day in trip.days} == set(prefs.city_ids)
    assert len({s.poi.id for s in steps}) == len(steps)
    assert [s.index for s in steps] == list(range(len(steps)))
    assert trip.summary.total_visit_min == sum(s.visit_minutes for s in steps)
    points = [f for f in trip.geojson["features"] if f["geometry"]["type"] == "Point"]
    assert [f["properties"]["poi_id"] for f in points] == [s.poi.id for s in steps]
    assert all(s.poi.id not in prefs.exclude for s in steps)
    if scenario["id"] == "step-free-only":
        assert not steps and trip.warnings
    if scenario["id"] == "conflicting-request":
        assert any(not r.satisfied and "exclu" in r.reason for r in trip.constraints_report)


def test_real_http_routes(client):
    result = client.post("/api/itinerary?start_date=2026-12-22", json={"city_ids": ["rabat"]})
    assert result.status_code == 200
    trip = Itinerary.model_validate(result.json())
    assert trip.days[0].city_id == "rabat" and trip.days[0].steps
    places = client.get("/api/pois?city_id=rabat&tag=history").json()["items"]
    assert places and all(p["city_id"] == "rabat" and "history" in p["tags"] for p in places)
    route = client.get("/api/route?from=chellah&to=hassan-tower&mode=walk").json()["features"][0]
    assert route["geometry"]["type"] == "LineString" and route["properties"]["distance_m"] > 0


def test_transfer_charged_before_visits(planner):
    prefs = Preferences(city_ids=["fes", "rabat"], days=2, hours_per_day=6)
    trip = planner.plan(prefs, start_date=date(2026, 12, 22))
    second = trip.days[1]
    transfer = planner.cities.transfer("fes", "rabat", prefs.transport)
    assert trip.summary.total_travel_min == transfer["duration_min"] + sum(
        s.leg_from_previous.duration_min for d in trip.days for s in d.steps if s.leg_from_previous)
    assert second.steps
    hour, minute = map(int, second.steps[0].arrival.split(":"))
    assert hour * 60 + minute >= 9 * 60 + transfer["duration_min"]


def test_bad_requests(client):
    for prefs in ({"city_ids": ["missing"]}, {"city_ids": ["fes", "rabat"], "days": 1},
                  {"city_ids": ["fes", "rabat"], "days": 2, "hours_per_day": 1}):
        assert client.post("/api/itinerary", json=prefs).status_code == 422
    assert client.get("/api/route?from=91,2&to=chellah").status_code == 422
    assert client.get("/api/pois?city_id=missing").status_code == 404
