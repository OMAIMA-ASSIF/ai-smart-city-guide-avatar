"""Chaque fixture de docs/fixtures/ doit respecter le contrat (src/pipeline/messages.py)."""

import pytest

from src.api._fixtures import load_fixture
from src.pipeline.messages import (
    ItineraryData,
    LandmarkResult,
    Preferences,
    Sources,
    StepFocus,
)

CASES = [
    ("landmark_result.recognized", LandmarkResult),
    ("landmark_result.uncertain", LandmarkResult),
    ("landmark_result.unknown", LandmarkResult),
    ("sources.sample", Sources),
    ("itinerary.sample", ItineraryData),
    ("step_focus.sample", StepFocus),
    ("preferences.sample", Preferences),
]


@pytest.mark.parametrize("name,model", CASES)
def test_fixture_respects_contract(name, model):
    model.model_validate(load_fixture(name))


def test_geojson_points_use_zero_based_index_like_steps():
    data = ItineraryData.model_validate(load_fixture("itinerary.sample"))
    step_indexes = [s.index for d in data.days for s in d.steps]
    point_indexes = [
        f["properties"]["index"]
        for f in data.geojson["features"]
        if f["geometry"]["type"] == "Point"
    ]
    assert step_indexes == point_indexes == list(range(len(step_indexes)))
