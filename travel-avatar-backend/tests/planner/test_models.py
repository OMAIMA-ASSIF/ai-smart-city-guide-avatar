import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from src.pipeline.messages import StepFocus
from src.planner.models import Itinerary, Poi

BACKEND = Path(__file__).resolve().parents[2]
FIXTURES = BACKEND.parent / "docs" / "fixtures"


def test_example_matches_focus_and_landmark_registry():
    itinerary = Itinerary.model_validate_json((FIXTURES / "itinerary.sample.json").read_bytes())
    focus = StepFocus.model_validate_json((FIXTURES / "step_focus.sample.json").read_bytes())
    registry = json.loads((BACKEND / "data/landmarks/landmarks.json").read_bytes())
    cities = {place["id"]: place["city_id"] for place in registry}
    assert focus.itinerary_id == itinerary.itinerary_id
    poi = itinerary.days[focus.day].steps[focus.index].poi
    assert (poi.id, poi.lat, poi.lng) == (focus.poi_id, focus.lat, focus.lng)
    for day in itinerary.days:
        for step in day.steps:
            if step.poi.landmark_id:
                assert cities[step.poi.landmark_id] == day.city_id


def test_poi_rejects_open_hours_on_closed_day():
    with pytest.raises(ValidationError, match="both open and closed"):
        Poi(id="demo", name="Demo", city_id="fes", lat=34, lng=-5,
            categories=["history"], visit_minutes=30, popularity=0.5,
            closed_days=["mon"], open_hours={"mon": [("09:00", "12:00")]})

