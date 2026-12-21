from types import SimpleNamespace

import pytest

from evaluation.planner.run_eval import BACKEND, START_DATE, build_planner, replay
from src.planner.models import Preferences


def test_replay_detects_broken_schedule_and_summary():
    planner = build_planner(SimpleNamespace(DATA_DIR=BACKEND / "data", ROUTING_PROVIDER="haversine",
                                            PLANNER_SCORE_WEIGHTS={}))
    prefs = Preferences(city_ids=["rabat"])
    trip = planner.plan(prefs, start_date=START_DATE)
    order = [[s.poi.id for s in trip.days[0].steps]]
    travel, issues = replay(planner, prefs, trip, order, check_output=True)
    assert travel == trip.summary.total_travel_min and issues == []
    trip.days[0].steps[0].arrival = "00:01"
    trip.summary.total_travel_min += 1
    assert set(replay(planner, prefs, trip, order, check_output=True)[1]) >= {"schedule", "travel_summary"}
    with pytest.raises(ValueError, match="Different stops"):
        replay(planner, prefs, trip, [[]])
