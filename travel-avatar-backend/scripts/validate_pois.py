"""Verifier le catalogue M3 et ses references aux donnees de M1 et M2."""

import csv
import json
from itertools import combinations
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.planner.poi_repository import DATA, PoiRepository


def validate(data: Path = DATA) -> PoiRepository:
    repo = PoiRepository(data / "planner")
    if len(repo.cities) < 6 or len(repo.pois) < 60:
        raise ValueError("Expected at least six cities and sixty POIs")
    landmarks = json.loads((data / "landmarks/landmarks.json").read_text(encoding="utf-8"))
    cities = {row["id"]: row["city_id"] for row in landmarks}
    with (data / "corpus/sources.csv").open(encoding="utf-8-sig", newline="") as file:
        documents = {row["id"] for row in csv.DictReader(file)}
    for poi in repo.pois.values():
        if poi.landmark_id and cities.get(poi.landmark_id) != poi.city_id:
            raise ValueError(f"Invalid landmark reference: {poi.id}")
        if poi.corpus_id and poi.corpus_id not in documents:
            raise ValueError(f"Invalid corpus reference: {poi.id}")
    matrix = json.loads((data / "planner/intercity.json").read_text(encoding="utf-8"))
    pairs = set()
    for route in matrix["connections"]:
        a, b = sorted((route["origin"], route["destination"]))
        mode = route["mode"]
        if (a == b or a not in repo.cities or b not in repo.cities
                or mode not in {"road", "rail"} or (a, b, mode) in pairs
                or min(route["distance_km"], route["duration_min"]) <= 0):
            raise ValueError(f"Invalid intercity connection: {route}")
        pairs.add((a, b, mode))
    for a, b in combinations(sorted(repo.cities), 2):
        if (a, b, "road") not in pairs:
            raise ValueError(f"Missing road connection: {a}, {b}")
    return repo


if __name__ == "__main__":
    repository = validate()
    print(f"OK: {len(repository.pois)} POI, {len(repository.cities)} cities")
