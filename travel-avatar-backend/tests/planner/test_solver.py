from types import SimpleNamespace

import pytest

from src.pipeline.messages import StartPoint
from src.planner.distance import HaversineProvider, TravelCost
from src.planner.models import Poi, Preferences
from src.planner.poi_repository import PoiRepository
from src.planner.scoring import ScoreWeights, score_poi
from src.planner.solver import solve_day


def place(id, **overrides):
    fields = dict(id=id, city_id="fes", name=id, categories=["museum"], tags=["art"],
                  lat=34, lng=-5, visit_minutes=30, popularity=0.5,
                  open_hours={"mon": [("09:00", "18:00")]})
    return Poi(**(fields | overrides))


def plan(pois, *, weekday="mon", **settings):
    prefs = Preferences(city_ids=["fes"], **settings)
    points = [*pois, prefs.start_point] if prefs.start_point else pois
    return solve_day(pois, prefs, HaversineProvider().matrix(points, prefs.transport), weekday=weekday)


def test_rank_and_configurable_weights():
    art = place("a")
    other = place("b", tags=["crafts"], popularity=1)
    prefs = Preferences(city_ids=["fes"], interests=["art"])
    assert score_poi(art, prefs) > score_poi(other, prefs)
    weights = ScoreWeights.from_config(SimpleNamespace(PLANNER_SCORE_WEIGHTS={"interest": 0}))
    assert score_poi(other, prefs, weights) > score_poi(art, prefs, weights)
    assert plan([art, other], hours_per_day=0.5, must_see=["b"])[0].poi.id == "b"
    assert not plan([art], must_see=["a"], exclude=["a"])


def test_split_hours_waiting_and_deterministic_order():
    late = place("late", open_hours={"mon": [("09:00", "09:10"), ("10:00", "10:30")]})
    early = place("early", open_hours={"mon": [("09:00", "09:30")]})
    expected = [("early", "09:00", "09:30"), ("late", "10:00", "10:30")]
    for inputs in ([late, early], [early, late]):
        result = plan(inputs, hours_per_day=1.5)
        assert [(s.poi.id, s.arrival, s.departure) for s in result] == expected
    assert len(plan([early, late], hours_per_day=1)) == 1


def test_closures_and_unknown_hours():
    repo = PoiRepository()
    fort = repo.by_id("fes-borj-nord")
    assert not plan([fort], weekday="mon")
    assert plan([fort], weekday="tue")[0].arrival == "09:00"
    unknown = place("unknown", open_hours={})
    prefs = Preferences(city_ids=["fes"])
    matrix = HaversineProvider().matrix([unknown], "walk")
    assert not solve_day([unknown], prefs, matrix, weekday="mon")
    assert solve_day([unknown], prefs, matrix, weekday="mon", allow_unknown_hours=True)


def test_accessibility_and_rest_time():
    accessible = place("a", accessibility={"step_free": True})
    unknown = place("b")
    assert [s.poi.id for s in plan([accessible, unknown], accessibility={"step_free_only": True})] == ["a"]
    assert len(plan([accessible, unknown], hours_per_day=1)) == 2
    assert len(plan([accessible, unknown], hours_per_day=1, accessibility={"rest_breaks": True})) == 1
    assert len(plan([accessible, unknown], hours_per_day=1, pace="relaxed")) == 1


def test_start_point_direction_and_walking_limit():
    poi = place("first")
    prefs = Preferences(city_ids=["fes"], start_point=StartPoint(lat=34, lng=-5),
                        hours_per_day=1, accessibility={"max_walk_km_per_day": 1})
    zero = TravelCost(0, 0, "osrm")
    matrix = [[zero, TravelCost(3000, 60, "osrm")], [TravelCost(900, 20, "osrm"), zero]]
    first = solve_day([poi], prefs, matrix, weekday="mon")[0]
    assert (first.arrival, first.departure, first.leg_from_previous.distance_m) == ("09:20", "09:50", 900)
    prefs.accessibility.max_walk_km_per_day = 0.8
    assert not solve_day([poi], prefs, matrix, weekday="mon")
    with pytest.raises(ValueError, match="Matrix"):
        solve_day([poi], prefs, [[zero]], weekday="mon")


def test_walk_budget_counts_all_legs_and_preserves_mandatory_limits():
    pois = [place("a"), place("b"), place("c")]
    costs = [[TravelCost(0, 0, "osrm") if i == j else TravelCost(700, 10, "osrm")
              for j in range(3)] for i in range(3)]
    prefs = Preferences(city_ids=["fes"], hours_per_day=3, must_see=["a", "b", "c"],
                        accessibility={"max_walk_km_per_day": 1})
    steps = solve_day(pois, prefs, costs, weekday="mon")
    assert len(steps) == 2
    assert sum(s.leg_from_previous.distance_m for s in steps if s.leg_from_previous) == 700


def test_exact_closing_boundary_and_explicit_closure():
    poi = place("a", open_hours={"mon": [("09:00", "09:30")]}, closed_days=["tue"])
    assert plan([poi], start_time="09:00")[0].departure == "09:30"
    assert not plan([poi], start_time="09:01")
    prefs = Preferences(city_ids=["fes"], must_see=["a"])
    assert not solve_day([poi], prefs, [[TravelCost(0, 0, "osrm")]],
                         weekday="tue", allow_unknown_hours=True)
