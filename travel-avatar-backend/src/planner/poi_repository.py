"""Chargement du catalogue local et recherche de lieux."""

import json
from pathlib import Path

from pydantic import BaseModel

from src.pipeline.messages import Accessibility, StartPoint
from src.planner.accessibility import meets_accessibility
from src.planner.models import Poi

DATA = Path(__file__).resolve().parents[2] / "data"


class City(BaseModel):
    id: str
    name: dict[str, str]
    center: StartPoint
    bbox: tuple[float, float, float, float]
    default_transport: str


class PoiRepository:
    def __init__(self, directory: Path = DATA / "planner"):
        self.cities: dict[str, City] = {}
        self.pois: dict[str, Poi] = {}
        for row in json.loads((directory / "cities.json").read_text(encoding="utf-8")):
            city = City.model_validate(row)
            west, south, east, north = city.bbox
            if city.id in self.cities or not (
                -180 <= west <= city.center.lng <= east <= 180
                and -90 <= south <= city.center.lat <= north <= 90
            ):
                raise ValueError(f"Invalid or duplicate city: {city.id}")
            self.cities[city.id] = city
        for row in json.loads((directory / "pois.json").read_text(encoding="utf-8")):
            poi = Poi.model_validate(row)
            if poi.id in self.pois or poi.city_id not in self.cities:
                raise ValueError(f"Duplicate POI or unknown city: {poi.id}")
            west, south, east, north = self.cities[poi.city_id].bbox
            if not (west <= poi.lng <= east and south <= poi.lat <= north):
                raise ValueError(f"Coordinates outside {poi.city_id}: {poi.id}")
            self.pois[poi.id] = poi

    def by_id(self, poi_id: str) -> Poi:
        return self.pois[poi_id]

    def by_city(self, city_id: str) -> list[Poi]:
        return [poi for poi in self.pois.values() if poi.city_id == city_id]

    def filter(self, interests: list[str], accessibility: Accessibility) -> list[Poi]:
        tags = set(interests)
        return [
            poi for poi in self.pois.values()
            if (not tags or tags.intersection(poi.tags))
            and meets_accessibility(poi, accessibility)
        ]
