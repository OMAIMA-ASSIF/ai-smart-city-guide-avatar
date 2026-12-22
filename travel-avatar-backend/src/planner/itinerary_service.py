"""Compose single-day solves, transfers and map data for a complete trip."""

from datetime import date
from uuid import uuid4

from src.pipeline.messages import StartPoint, Summary
from src.planner.accessibility import is_accessible
from src.planner.distance import DistanceProvider
from src.planner.intercity import Intercity
from src.planner.models import ConstraintResult, DayPlan, Itinerary, Preferences
from src.planner.poi_repository import PoiRepository
from src.planner.scoring import ScoreWeights, score_poi
from src.planner.solver import solve_day

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def feature(geometry_type, coordinates, **properties):
    return {"type": "Feature", "geometry": {"type": geometry_type, "coordinates": coordinates},
            "properties": properties}


class ItineraryService:
    def __init__(self, repo: PoiRepository, distances: DistanceProvider, cities: Intercity,
                 weights: ScoreWeights):
        self.repo = repo
        self.distances = distances
        self.cities = cities
        self.weights = weights

    def plan(self, prefs: Preferences, *, start_date: date | None = None) -> Itinerary:
        start_date = start_date or date.today()
        if unknown := set(prefs.city_ids) - self.repo.cities.keys():
            raise ValueError("Ville inconnue: " + ", ".join(sorted(unknown)))
        hour, minute = map(int, prefs.start_time.split(":"))
        if hour >= 24 or minute >= 60:
            raise ValueError("Heure de depart invalide")
        if prefs.accessibility.max_walk_km_per_day is not None and prefs.accessibility.max_walk_km_per_day < 0:
            raise ValueError("Distance de marche negative")
        start = hour * 60 + minute
        budget = min(1440 - start, int(prefs.hours_per_day * 60))
        demand = {city: sum(1 + max(0, score_poi(p, prefs, self.weights))
                            for p in self.repo.by_city(city) if p.id not in prefs.exclude
                            and p.open_hours and is_accessible(p, prefs)) for city in prefs.city_ids}
        sequence = self.cities.plan_cities_sequence(prefs.city_ids, prefs.days, demand, prefs.transport)
        days, features, warnings, report = [], [], [], []
        visited = set()
        distance_m = travel_min = visit_min = 0

        for day, city in enumerate(sequence):
            transfer_min = 0
            if day and city != sequence[day - 1]:
                transfer = self.cities.transfer(sequence[day - 1], city, prefs.transport)
                transfer_min = transfer["duration_min"]
                if transfer_min > budget:
                    raise ValueError(f"Le transfert vers {city} demande {transfer_min} min, budget {budget} min.")
                travel_min += transfer_min
                distance_m += round(1000 * transfer["distance_km"])
                warnings.append(f"Transfert {sequence[day - 1]} -> {city}: {transfer_min} min ({transfer['mode']}, estimation).")
            origin = prefs.start_point if day == 0 else None
            candidates = [p for p in self.repo.by_city(city) if p.id not in visited]
            steps = []
            if transfer_min < budget and candidates:
                clock = start + transfer_min
                daily = prefs.model_copy(update={"start_point": origin, "start_time": f"{clock // 60:02}:{clock % 60:02}",
                                                 "hours_per_day": (budget - transfer_min) / 60})
                matrix = self.distances.matrix([*candidates, origin] if origin else candidates, prefs.transport)
                steps = solve_day(candidates, daily, matrix, weekday=WEEKDAYS[(start_date.weekday() + day) % 7],
                                  weights=self.weights)
            coords = [[origin.lng, origin.lat]] if origin else []
            for step in steps:
                poi = step.poi
                step.index = len(visited)
                visited.add(poi.id)
                visit_min += step.visit_minutes
                if leg := step.leg_from_previous:
                    distance_m += leg.distance_m
                    travel_min += leg.duration_min
                point = [poi.lng, poi.lat]
                coords.append(point)
                features.append(feature("Point", point, day=day, index=step.index, poi_id=poi.id, name=poi.name))
            if len(coords) >= 2:
                features.append(feature("LineString", coords, day=day, kind="route", geometry_source="waypoints"))
            reason = (f"{len(steps)} visite(s) a {city}." if steps else
                      f"Aucune visite a {city} compatible avec les horaires connus et les contraintes.")
            report.append(ConstraintResult(constraint=f"day_{day}_visits", satisfied=bool(steps), reason=reason))
            if not steps:
                warnings.append(reason)
            days.append(DayPlan(day=day, city_id=city, steps=steps))
        for poi_id in dict.fromkeys(prefs.must_see):
            ok = poi_id in visited
            poi = self.repo.pois.get(poi_id)
            if ok:
                cause = "planifie."
            elif poi is None or poi.city_id not in sequence:
                cause = "absent du catalogue des villes demandees."
            elif poi_id in prefs.exclude:
                cause = "explicitement exclu."
            elif not is_accessible(poi, prefs):
                cause = "accessibilite incompatible ou inconnue."
            elif not poi.open_hours:
                cause = "horaires inconnus."
            else:
                cause = "aucune place retenue dans le programme sous contraintes."
            reason = f"{poi_id}: {cause}"
            report.append(ConstraintResult(constraint="must_see", satisfied=ok, reason=reason))
            if not ok:
                warnings.append(reason)
        summary = Summary(days=len(days), total_visit_min=visit_min, total_travel_min=travel_min,
                          total_distance_km=round(distance_m / 1000, 3))
        return Itinerary(itinerary_id=str(uuid4()), days=days, summary=summary, warnings=warnings,
                         constraints_report=report, geojson={"type": "FeatureCollection", "features": features})

    def point(self, value: str):
        if value in self.repo.pois:
            return self.repo.by_id(value)
        try:
            lat, lng = map(float, value.split(","))
            return StartPoint(lat=lat, lng=lng)
        except ValueError:
            raise ValueError("Point attendu: identifiant de POI ou lat,lng") from None

    def route(self, origin: str, destination: str, mode):
        points = [self.point(origin), self.point(destination)]
        cost = self.distances.matrix(points, mode)[0][1]
        line = feature("LineString", [[p.lng, p.lat] for p in points], mode=mode, source=cost.source,
                       geometry_source="waypoints", distance_m=cost.distance_m, duration_min=cost.duration_min)
        return {"type": "FeatureCollection", "features": [line]}
