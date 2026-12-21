import io
import json
from types import SimpleNamespace

import pytest

from src.pipeline.messages import StartPoint
from src.planner.distance import HaversineProvider, OsrmProvider, TravelCost, build_distance_provider


POINTS = [StartPoint(lat=0, lng=0), StartPoint(lat=0, lng=1)]


def test_offline_units_and_limits():
    provider = HaversineProvider()
    assert provider.matrix([], "car") == []
    assert provider.matrix(POINTS[:1], "walk")[0][0].distance_m == 0
    walk = provider.matrix(POINTS, "walk")
    assert walk[0][1] == walk[1][0] == TravelCost(111195, 1483, "haversine")
    assert provider.matrix(POINTS, "taxi")[0][1].duration_min == 223
    with pytest.raises(ValueError):
        provider.matrix([StartPoint(lat=float("nan"), lng=0)], "walk")


def test_osrm_units_direction_cache_and_partial_fallback(tmp_path, monkeypatch):
    calls = []

    def respond(url, timeout):
        calls.append(url)
        assert timeout > 0
        return io.BytesIO(json.dumps({
            "code": "Ok", "distances": [[0, 120000], [None, 0]],
            "durations": [[0, 6001], [None, 0]],
        }).encode())

    monkeypatch.setattr("src.planner.distance.urlopen", respond)
    provider = OsrmProvider("http://example.test", tmp_path)
    matrix = provider.matrix(POINTS, "car")
    assert matrix[0][1] == TravelCost(120000, 101, "osrm")
    assert matrix[1][0].source == "haversine"
    assert OsrmProvider(provider.base_url, tmp_path).matrix(POINTS, "taxi") == matrix
    assert len(calls) == 1 and "/driving/0.0,0.0;1.0,0.0?" in calls[0]
    assert provider.matrix(POINTS, "walk")[0][1].source == "haversine"
    assert len(calls) == 1


@pytest.mark.parametrize("payload", [None, b"broken", b'{"code":"Ok","distances":[],"durations":[]}'])
def test_failure_falls_back_without_caching(tmp_path, monkeypatch, payload):
    def respond(*args, **kwargs):
        if payload is None:
            raise TimeoutError
        return io.BytesIO(payload)

    monkeypatch.setattr("src.planner.distance.urlopen", respond)
    provider = OsrmProvider("http://example.test", tmp_path)
    assert provider.matrix(POINTS, "car") == HaversineProvider().matrix(POINTS, "car")


def test_configuration_selects_provider():
    config = SimpleNamespace(ROUTING_PROVIDER="haversine", ROUTING_URL="")
    assert isinstance(build_distance_provider(config), HaversineProvider)
    config.ROUTING_PROVIDER = "osrm"
    assert isinstance(build_distance_provider(config), OsrmProvider)
