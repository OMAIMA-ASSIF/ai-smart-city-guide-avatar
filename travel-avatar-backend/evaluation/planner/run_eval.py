"""Reproduce the planner benchmark offline; optionally capture a fresh Groq baseline."""

import argparse
import csv
import json
import os
import sys
from datetime import date, timedelta
from math import ceil
from pathlib import Path
from statistics import median
from time import perf_counter_ns
from types import SimpleNamespace
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1]
sys.path.insert(0, str(BACKEND))

from src.planner import build_planner
from src.planner.models import Preferences

START_DATE = date(2026, 12, 22)
MODEL = "openai/gpt-oss-120b"
PROMPT = (
    "You are a Morocco travel guide. For each day, order the supplied stops as you would "
    "recommend visiting them, using your own judgment and no tools. Respect opening hours "
    "and preferences where possible. Use each supplied id exactly once on its assigned day. "
    "Return only a JSON object mapping scenario ids to arrays of days, each an array of ids. "
    "Keep empty days. No explanations."
)


def clock_minutes(value):
    h, m = map(int, value.split(":"))
    return 60 * h + m


def replay(planner, prefs, trip, orders, *, check_output=False):
    """Recompute directed leg costs and the earliest feasible schedule for a fixed order."""
    violations = set()
    seen = set()
    travel = 0
    opening = clock_minutes(prefs.start_time)
    deadline = min(1440, opening + int(60 * prefs.hours_per_day))
    if len(trip.days) != prefs.days or set(d.city_id for d in trip.days) != set(prefs.city_ids):
        violations.add("city_or_day_count")
    for i, (day, order) in enumerate(zip(trip.days, orders, strict=True)):
        if sorted(order) != sorted(s.poi.id for s in day.steps):
            raise ValueError(f"Different stops for day {i} of {trip.itinerary_id}")
        weekday = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")[(START_DATE + timedelta(days=i)).weekday()]
        now = opening
        if i and trip.days[i - 1].city_id != day.city_id:
            transfer = planner.cities.transfer(trip.days[i - 1].city_id, day.city_id, prefs.transport)
            now += transfer["duration_min"]
            travel += transfer["duration_min"]
        previous = prefs.start_point if i == 0 else None
        walking = 0
        for j, poi_id in enumerate(order):
            poi = planner.repo.by_id(poi_id)
            if poi.id in seen or poi.id in prefs.exclude or poi.city_id != day.city_id:
                violations.add("selection")
            seen.add(poi.id)
            if prefs.accessibility.step_free_only and (
                poi.accessibility.step_free is not True or poi.accessibility.many_stairs is True
            ):
                violations.add("accessibility")
            if previous is not None:
                leg = planner.distances.matrix([previous, poi], prefs.transport)[0][1]
                travel += leg.duration_min
                now += leg.duration_min
                if prefs.transport in {"walk", "mixed"}:
                    walking += leg.distance_m
            if j and prefs.accessibility.rest_breaks:
                now += 10
            duration = ceil(poi.visit_minutes * {"relaxed": 1.25, "normal": 1, "fast": 0.85}[prefs.pace])
            windows = sorted((clock_minutes(a), clock_minutes(b)) for a, b in poi.open_hours.get(weekday, []))
            arrival = next((max(a, now) for a, b in windows if max(a, now) + duration <= b), None)
            if arrival is None or weekday in poi.closed_days:
                violations.add("opening_hours")
            arrival = now if arrival is None else arrival
            if check_output:
                step = day.steps[j]
                scheduled = clock_minutes(step.arrival)
                if (scheduled < arrival or not any(a <= scheduled and scheduled + duration <= b for a, b in windows)
                        or clock_minutes(step.departure) != scheduled + duration or step.visit_minutes != duration):
                    violations.add("schedule")
                arrival = scheduled
            now = arrival + duration
            previous = poi
        if now > deadline:
            violations.add("time_budget")
        limit = prefs.accessibility.max_walk_km_per_day
        if limit is not None and walking > limit * 1000:
            violations.add("walking_budget")
    if check_output and trip.summary.total_travel_min != travel:
        violations.add("travel_summary")
    return travel, sorted(violations)


def capture_orders(cases, path):
    from dotenv import dotenv_values

    key = os.getenv("GROQ_API_KEY") or dotenv_values(BACKEND.parent / ".env").get("GROQ_API_KEY")
    if not key:
        raise ValueError("GROQ_API_KEY required for capture")
    messages = [{"role": "system", "content": PROMPT}, {"role": "user", "content": json.dumps(cases)}]
    payload = {"model": MODEL, "messages": messages, "temperature": 0,
               "response_format": {"type": "json_object"}}
    request = Request("https://api.groq.com/openai/v1/chat/completions", data=json.dumps(payload).encode(),
                      headers={"Authorization": "Bearer " + key, "Content-Type": "application/json",
                               "User-Agent": "city-guide-planner-eval"})
    with urlopen(request, timeout=90) as response:
        answer = json.load(response)
    orders = json.loads(answer["choices"][0]["message"]["content"])
    if set(orders) != {case["id"] for case in cases}:
        raise ValueError("Baseline scenario ids do not match")
    for case in cases:
        for actual, expected in zip(orders[case["id"]], case["days"], strict=True):
            if sorted(actual) != [p["id"] for p in expected["stops"]]:
                raise ValueError(f"LLM changed selected stops in {case['id']}")
    snapshot = {"model": answer["model"], "request_id": answer["id"], "orders": orders}
    path.write_text(json.dumps(snapshot, indent=2) + "\n", encoding="utf8")
    return orders


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=HERE / "results" / date.today().isoformat())
    parser.add_argument("--llm-orders", type=Path, default=HERE / "llm_orders.json")
    parser.add_argument("--capture-llm", action="store_true")
    args = parser.parse_args()
    planner = build_planner(SimpleNamespace(DATA_DIR=BACKEND / "data", ROUTING_PROVIDER="haversine",
                                            PLANNER_SCORE_WEIGHTS={}))
    scenarios = json.loads((HERE / "scenarios.json").read_text(encoding="utf8"))
    runs, cases = [], []
    for scenario in scenarios:
        prefs = Preferences.model_validate(scenario["preferences"])
        times = []
        for _ in range(7):
            start = perf_counter_ns()
            trip = planner.plan(prefs, start_date=START_DATE)
            times.append((perf_counter_ns() - start) / 1e6)
        runs.append((scenario["id"], prefs, trip, median(times)))
        days = []
        for day in trip.days:
            places = sorted((planner.repo.by_id(s.poi.id) for s in day.steps), key=lambda p: p.id)
            days.append({"city": day.city_id, "stops": [{"id": p.id, "name": p.name, "lat": p.lat,
                                                         "lng": p.lng} for p in places]})
        cases.append({"id": scenario["id"], "preferences": scenario["preferences"],
                      "start_date": START_DATE.isoformat(), "days": days})
    if args.capture_llm:
        orders = capture_orders(cases, args.llm_orders)
    else:
        orders = json.loads(args.llm_orders.read_text(encoding="utf8"))["orders"]
    rows = []
    for key, prefs, trip, elapsed in runs:
        selected = [[s.poi.id for s in d.steps] for d in trip.days]
        ids = {p for day in selected for p in day}
        tags = {tag for p in ids for tag in planner.repo.by_id(p).tags}
        travel, issues = replay(planner, prefs, trip, selected, check_output=True)
        naive, naive_issues = replay(planner, prefs, trip, [sorted(day) for day in selected])
        llm, llm_issues = replay(planner, prefs, trip, orders[key])
        rows.append(dict(scenario=key, visits=len(ids), empty_days=sum(not day for day in selected),
                         constraint_violations="|".join(issues), interests_hit=len(set(prefs.interests) & tags),
                         interests_requested=len(set(prefs.interests)), missing_must_see="|".join(sorted(set(prefs.must_see)-ids)),
                         travel_min=travel, naive_min=naive, naive_violations="|".join(naive_issues),
                         llm_min=llm, llm_violations="|".join(llm_issues),
                         median_ms=round(elapsed, 3)))
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / "scenarios.csv").open("w", newline="", encoding="utf8") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} scenarios -> {args.out}")
    if any(row["constraint_violations"] for row in rows):
        raise SystemExit("Constraint violations detected; inspect scenarios.csv")


if __name__ == "__main__":
    main()
