"""Deterministic greedy insertion under a single day's time and walking budgets."""

from dataclasses import dataclass
from math import ceil
from typing import Sequence

from src.pipeline.messages import Leg, PoiRef, Step
from src.planner.accessibility import is_accessible
from src.planner.distance import Matrix
from src.planner.models import Poi, Preferences, Weekday
from src.planner.scoring import ScoreWeights, score_poi


def _minutes(clock: str) -> int:
    hour, minute = map(int, clock.split(":"))
    if not (0 <= hour < 24 and 0 <= minute < 60):
        raise ValueError(f"Invalid clock time: {clock}")
    return hour * 60 + minute


def _clock(minutes: int) -> str:
    return f"{minutes // 60:02}:{minutes % 60:02}"


@dataclass(frozen=True)
class Visit:
    point: int
    arrival: int
    departure: int
    leg: Leg | None


def solve_day(candidates: Sequence[Poi], prefs: Preferences, matrix: Matrix, *,
              weekday: Weekday, weights: ScoreWeights = ScoreWeights(),
              allow_unknown_hours: bool = False) -> list[Step]:
    """Matrix order is candidate order, with the optional start point appended last.

    A day stays in one city. Call separately for each scheduled city and weekday.
    Unknown schedules require explicit opt-in; explicit closures always apply.
    """
    n = len(candidates)
    size = n + int(prefs.start_point is not None)
    if len(matrix) != size or any(len(row) != size for row in matrix):
        raise ValueError("Matrix must cover candidates and optional start point")
    if len({p.id for p in candidates}) != n or len({p.city_id for p in candidates}) > 1:
        raise ValueError("Expected unique POIs from one city")
    if weekday not in ("mon", "tue", "wed", "thu", "fri", "sat", "sun"):
        raise ValueError("Invalid weekday")
    start = _minutes(prefs.start_time)
    end = min(1440, start + int(60 * prefs.hours_per_day))
    mode = "walk" if prefs.transport == "mixed" else prefs.transport
    limit = prefs.accessibility.max_walk_km_per_day
    excluded = set(prefs.exclude)
    windows = {}
    durations = {}
    scores = {}
    for i, poi in enumerate(candidates):
        if (poi.city_id not in prefs.city_ids or poi.id in excluded or weekday in poi.closed_days
                or not is_accessible(poi, prefs)):
            continue
        slots = sorted((_minutes(a), _minutes(b)) for a, b in poi.open_hours.get(weekday, []))
        if not poi.open_hours and allow_unknown_hours:
            slots = [(0, 1440)]
        if slots:
            windows[i] = slots
            durations[i] = ceil(poi.visit_minutes * {"relaxed": 1.25, "normal": 1, "fast": 0.85}[prefs.pace])
            scores[i] = score_poi(poi, prefs, weights)

    def schedule(order: list[int]) -> list[Visit] | None:
        now, walking = start, 0
        previous = n if prefs.start_point is not None else None
        visits = []
        for i in order:
            leg = None
            if previous is not None:
                travel = matrix[previous][i]
                leg = Leg(mode=mode, distance_m=travel.distance_m, duration_min=travel.duration_min)
                now += travel.duration_min
                if mode == "walk":
                    walking += travel.distance_m
                    if limit is not None and walking > limit * 1000:
                        return None
            if visits and prefs.accessibility.rest_breaks:
                now += 10
            for opens, closes in windows[i]:
                arrival = max(now, opens)
                departure = arrival + durations[i]
                if departure <= min(closes, end):
                    break
            else:
                return None
            visits.append(Visit(i, arrival, departure, leg))
            now, previous = departure, i
        return visits

    order: list[int] = []
    visits: list[Visit] = []
    pending = set(windows)
    while True:
        best = None
        for i in pending:
            for position in range(len(order) + 1):
                trial = order[:position] + [i] + order[position:]
                planned = schedule(trial)
                if planned is None:
                    continue
                key = (-scores[i], planned[-1].departure, candidates[i].id, position)
                if best is None or key < best[0]:
                    best = key, trial, planned, i
        if best is not None:
            _, order, visits, chosen = best
            pending.remove(chosen)
            continue

        # A segment reversal can free time for another insertion. Re-simulate
        # every leg: driving times may be asymmetric and visits have windows.
        improved = None
        for left in range(len(order) - 1):
            for right in range(left + 2, len(order) + 1):
                trial = order[:left] + order[left:right][::-1] + order[right:]
                planned = schedule(trial)
                if planned is None or planned[-1].departure >= visits[-1].departure:
                    continue
                if improved is None or planned[-1].departure < improved[1][-1].departure:
                    improved = trial, planned
        if improved is None:
            break
        order, visits = improved

    steps = []
    for index, visit in enumerate(visits):
        poi = candidates[visit.point]
        ref = PoiRef(id=poi.id, name=poi.name, lat=poi.lat, lng=poi.lng,
                     category=poi.categories[0], landmark_id=poi.landmark_id)
        steps.append(Step(index=index, poi=ref, arrival=_clock(visit.arrival),
                          departure=_clock(visit.departure), visit_minutes=durations[visit.point],
                          leg_from_previous=visit.leg))
    return steps
