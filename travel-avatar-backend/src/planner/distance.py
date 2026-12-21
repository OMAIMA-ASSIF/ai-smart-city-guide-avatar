"""Travel matrices in metres and whole minutes, in input point order."""

import json
import math
import sqlite3
from collections.abc import Sequence
from contextlib import closing
from dataclasses import dataclass
from http.client import HTTPException
from pathlib import Path
from typing import Literal, Protocol
from urllib.request import urlopen


class Point(Protocol):
    lat: float
    lng: float


Mode = Literal["walk", "car", "taxi", "mixed"]
# Without a per-leg decision, mixed travel uses walking time conservatively.
SPEED_KMH = {"walk": 4.5, "car": 30, "taxi": 30, "mixed": 4.5}


@dataclass(frozen=True)
class TravelCost:
    distance_m: int
    duration_min: int
    source: Literal["haversine", "osrm"]


Matrix = list[list[TravelCost]]


class DistanceProvider(Protocol):
    def matrix(self, points: Sequence[Point], mode: Mode) -> Matrix: ...


def _validate(points: Sequence[Point], mode: Mode) -> None:
    if mode not in SPEED_KMH:
        raise ValueError(f"Unsupported travel mode: {mode}")
    for point in points:
        if not (-90 <= point.lat <= 90 and -180 <= point.lng <= 180):
            raise ValueError("Invalid geographic coordinates")


def great_circle_metres(a: Point, b: Point) -> float:
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    h = (math.sin((lat2 - lat1) / 2) ** 2
         + math.cos(lat1) * math.cos(lat2) * math.sin(math.radians(b.lng - a.lng) / 2) ** 2)
    return 12_742_000 * math.asin(math.sqrt(min(1.0, h)))


def _estimate(a: Point, b: Point, mode: Mode) -> TravelCost:
    metres = great_circle_metres(a, b)
    return TravelCost(round(metres), math.ceil(metres * 0.06 / SPEED_KMH[mode]), "haversine")


class HaversineProvider:
    def matrix(self, points: Sequence[Point], mode: Mode) -> Matrix:
        _validate(points, mode)
        return [[_estimate(a, b, mode) for b in points] for a in points]


class OsrmProvider:
    """The configured OSRM endpoint serves a driving graph (car and taxi)."""

    def __init__(self, base_url: str, cache_dir: Path, timeout: float = 5):
        self.base_url = base_url.rstrip("/")
        self.cache_dir = cache_dir
        self.timeout = timeout

    def _cache(self, url: str, payload: str | None = None) -> str | None:
        try:
            self.cache_dir.mkdir(parents=True, exist_ok=True)
            with closing(sqlite3.connect(self.cache_dir / "tables.sqlite3", timeout=1)) as db:
                db.execute("CREATE TABLE IF NOT EXISTS tables (url TEXT PRIMARY KEY, payload TEXT NOT NULL)")
                if payload is None:
                    row = db.execute("SELECT payload FROM tables WHERE url = ?", (url,)).fetchone()
                    return row[0] if row else None
                db.execute("INSERT OR REPLACE INTO tables VALUES (?, ?)", (url, payload))
                db.commit()
        except (OSError, sqlite3.Error):
            pass  # A read-only or busy cache must not prevent routing.
        return None

    def matrix(self, points: Sequence[Point], mode: Mode) -> Matrix:
        _validate(points, mode)
        if len(points) < 2 or mode in {"walk", "mixed"}:
            return HaversineProvider().matrix(points, mode)
        coords = ";".join(f"{p.lng},{p.lat}" for p in points)
        url = f"{self.base_url}/table/v1/driving/{coords}?annotations=distance,duration"
        cached = self._cache(url)
        if cached:
            try:
                return _decode(cached, points, mode)
            except (ValueError, KeyError, TypeError):
                pass
        try:
            with urlopen(url, timeout=self.timeout) as response:
                payload = response.read().decode("utf-8")
            result = _decode(payload, points, mode)
        except (OSError, HTTPException, ValueError, KeyError, TypeError):
            return HaversineProvider().matrix(points, mode)
        self._cache(url, payload)
        return result


def _decode(payload: str, points: Sequence[Point], mode: Mode) -> Matrix:
    data = json.loads(payload)
    if not isinstance(data, dict) or data.get("code") != "Ok":
        raise ValueError("OSRM table unavailable")
    distances, durations = data["distances"], data["durations"]
    n = len(points)
    for table in (distances, durations):
        if not isinstance(table, list) or len(table) != n:
            raise ValueError("Invalid OSRM table size")
        for row in table:
            if not isinstance(row, list) or len(row) != n:
                raise ValueError("Invalid OSRM row size")
            for value in row:
                if value is not None and (type(value) not in (float, int)
                                          or not math.isfinite(value) or value < 0):
                    raise ValueError("Invalid OSRM travel cost")
    result = []
    for i, start in enumerate(points):
        row = []
        for j, end in enumerate(points):
            metres, seconds = distances[i][j], durations[i][j]
            if metres is None or seconds is None:
                row.append(_estimate(start, end, mode))
            else:
                row.append(TravelCost(round(metres), math.ceil(seconds / 60), "osrm"))
        result.append(row)
    return result


def build_distance_provider(config) -> DistanceProvider:
    if config.ROUTING_PROVIDER == "haversine":
        return HaversineProvider()
    if config.ROUTING_PROVIDER == "osrm":
        cache = Path(__file__).resolve().parents[2] / "data/planner/cache"
        return OsrmProvider(config.ROUTING_URL or "https://router.project-osrm.org", cache)
    raise ValueError(f"Unsupported routing provider: {config.ROUTING_PROVIDER}")
