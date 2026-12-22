import io
import json

import pytest
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode

from src.pipeline.session_context import sessions
from src.pipeline.session_router import SessionRouter
from src.pipeline.tool_events import dispatch
from src.rag import tools_itinerary as tools


@pytest.fixture
def session():
    context = sessions.get_or_create("m3-tool-test", language="fr")
    yield context
    sessions.remove(context.session_id)


@pytest.mark.asyncio
async def test_streamed_plan_uses_saved_preferences_and_emits_map_event(session):
    await SessionRouter().route({"type": "preferences", "city_ids": ["fes"], "hours_per_day": 3,
                                 "accessibility": {"max_walk_km_per_day": 3}}, session)
    cfg = {"configurable": {"thread_id": session.session_id}}
    graph = StateGraph(MessagesState)
    graph.add_node("tools", ToolNode(tools.get_itinerary_tools()))
    graph.add_edge(START, "tools")
    graph.add_edge("tools", END)
    call = {"name": "plan_itinerary", "id": "call-1",
            "args": {"start_date": "2026-12-22", "preferences": {"accessibility": {"rest_breaks": True}}}}
    streams = graph.compile().astream({"messages": [AIMessage(content="", tool_calls=[call])]},
                                      cfg, stream_mode="messages")
    events = []
    async for msg, _ in streams:
        if isinstance(msg, ToolMessage):
            assert msg.status == "success", msg.content
            summary = json.loads(msg.content)
            assert "geojson" not in summary and summary["days"][0]["stops"]
            events.extend(dispatch(msg.name, msg.artifact))
    assert len(events) == 1
    event = events[0]
    assert event.pop("type") == "itinerary_data"
    assert event == session.itinerary and session.step_index == 0
    assert [s.poi.name for s in tools.Itinerary.model_validate(event).days[0].steps] == summary["days"][0]["stops"]
    assert event["days"][0]["city_id"] == "fes"
    assert session.preferences["hours_per_day"] == 3
    assert session.preferences["accessibility"]["max_walk_km_per_day"] == 3


def test_invalid_plan_preserves_session_and_cannot_select_another_session(session):
    session.itinerary = {"previous": True}
    cfg = {"configurable": {"thread_id": session.session_id}}
    assert "config" not in tools.plan_itinerary.tool_call_schema.model_json_schema()["properties"]
    with pytest.raises(ValueError):
        tools.plan_itinerary.invoke({"preferences": {"city_ids": ["missing"]}}, cfg)
    assert session.itinerary == {"previous": True}
    with pytest.raises(ValueError, match="No active"):
        tools.plan_itinerary.invoke({"preferences": {"city_ids": ["fes"]}}, {"configurable": {"thread_id": "absent"}})


def test_nearby_catalog_match_skips_google(monkeypatch):
    def unexpected(*args):
        pytest.fail("Google should only run after a local miss")
    monkeypatch.setattr(tools, "_google_places", unexpected)
    result = tools.find_places.invoke({"query": "Koutoubia", "lat": 31.624, "lng": -7.993, "radius_m": 500})
    assert [r["id"] for r in result["items"]] == ["koutoubia"]
    assert result["items"][0]["source"] == "catalog"


def test_google_fallback_filters_out_of_radius_results(monkeypatch):
    def respond(req, timeout):
        assert json.loads(req.data)["textQuery"] == "bakery"
        raw = {"places": [{"id": name, "displayName": {"text": name},
                           "location": {"latitude": lat, "longitude": -5}}
                          for name, lat in [("near", 34), ("far", 35)]]}
        return io.BytesIO(json.dumps(raw).encode())
    monkeypatch.setattr(tools, "urlopen", respond)
    args = {"query": "bakery", "lat": 34, "lng": -5}
    assert [r["id"] for r in tools.find_places.invoke(args)["items"]] == ["near"]
    def offline(*args, **kwargs):
        raise TimeoutError
    monkeypatch.setattr(tools, "urlopen", offline)
    assert tools.find_places.invoke(args)["warning"]
