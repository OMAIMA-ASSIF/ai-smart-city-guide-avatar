import json

from src.pipeline import tool_events
from src.pipeline.messages import MessageType


def test_geocode_is_registered_and_keeps_current_behaviour():
    payload = json.dumps([{"lat": 1.0, "lng": 2.0, "name": "A", "desc": "d"}, {"foo": 1}])
    messages = tool_events.dispatch("geocode_locations", payload)
    assert messages == [
        {"type": MessageType.GEOCODE_DATA, "locations": [{"lat": 1.0, "lng": 2.0, "name": "A", "desc": "d"}]}
    ]


def test_unknown_tool_returns_nothing():
    assert tool_events.dispatch("search_web", "texte libre") == []


def test_broken_handler_never_raises():
    tool_events.register_tool_event("boom", lambda r: 1 / 0)
    assert tool_events.dispatch("boom", None) == []


def test_custom_handler():
    tool_events.register_tool_event("demo", lambda r: [{"type": "x", "v": r}])
    assert tool_events.dispatch("demo", 3) == [{"type": "x", "v": 3}]
    assert "demo" in tool_events.registered_tools()
