"""Allocate consecutive days and read symmetric intercity transfer estimates."""

import json
from collections.abc import Sequence
from pathlib import Path


class Intercity:
    def __init__(self, path: Path):
        routes = json.loads(path.read_text(encoding="utf-8"))["connections"]
        self.connections = {(tuple(sorted((r["origin"], r["destination"]))), r["mode"]): r
                            for r in routes}

    def transfer(self, a: str, b: str, transport: str) -> dict:
        pair = tuple(sorted((a, b)))
        if transport == "mixed" and (pair, "rail") in self.connections:
            return self.connections[pair, "rail"]
        return self.connections[pair, "road"]

    def plan_cities_sequence(self, cities: Sequence[str], days: int, demand: dict[str, float],
                             transport: str) -> list[str]:
        cities = list(dict.fromkeys(cities))
        if days < len(cities):
            raise ValueError("Prevoir au moins un jour par ville.")
        order = cities[:1]
        remaining = cities[1:]
        while remaining:
            nearest = min(remaining, key=lambda c: self.transfer(order[-1], c, transport)["duration_min"])
            remaining.remove(nearest)
            order.append(nearest)
        counts = dict.fromkeys(order, 1)
        for _ in range(days - len(order)):
            city = max(order, key=lambda c: demand[c] / counts[c])
            counts[city] += 1
        return [c for c in order for _ in range(counts[c])]
