import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from src.pipeline.itinerary_narrator import ItineraryNarrator, voice_control
from src.pipeline.session_context import SessionContext
from src.planner.models import Itinerary
from src.planner.narration import CorpusPassages, build_step_scripts

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def session():
    trip = json.loads((ROOT.parent / "docs/fixtures/itinerary.sample.json").read_text())
    return SessionContext("tour", language="fr", itinerary=trip)


def test_local_sources_and_order(session):
    trip = Itinerary.model_validate(session.itinerary)
    scripts = build_step_scripts(trip, "fr", CorpusPassages(ROOT / "data/corpus/raw"))
    assert [s.step.index for s in scripts] == [0, 1, 2]
    assert scripts[0].passages and scripts[0].passages[0].source_url
    assert scripts[0].passages[0].landmark_id == scripts[0].step.poi.landmark_id
    assert "09:00" in scripts[0].facts


@pytest.mark.parametrize(("text", "command"), [
    ("Commencer la visite", ("start", None)), ("go to step 3", ("goto", 2)),
    ("Précédent !", ("previous", None)), ("التالي", ("next", None)),
    ("Which place is next?", None),
])
def test_recognized_voice_commands(text, command):
    assert voice_control(text) == command


@pytest.fixture
def tour(session):
    events = asyncio.Queue()

    async def speak(focus, text):
        await events.put(("focus", focus, text))

    async def done(focus):
        await events.put(("done", focus, ""))

    narrator = ItineraryNarrator(session, speak=speak, done=done, interrupt=AsyncMock(), render=AsyncMock())
    return narrator, events


async def event(events, kind, index):
    name, focus, text = await asyncio.wait_for(events.get(), 2)
    assert (name, focus.index) == (kind, index)
    if kind == "focus":
        assert text and focus.poi_id
    return focus


@pytest.mark.asyncio
async def test_guided_tour_advances_only_after_playback(tour):
    narrator, events = tour
    await narrator.start()
    for i in range(3):
        focus = await event(events, "focus", i)
        narrator.playback_finished("unrelated")
        assert events.empty()
        narrator.playback_finished(focus.speech_id)
        await event(events, "done", i)
    assert not await narrator.handle_control("next")
    await narrator.close()


@pytest.mark.asyncio
async def test_controls_cancel_stale_speech_and_handle_bounds(tour):
    narrator, events = tour
    await narrator.start()
    old = await event(events, "focus", 0)
    for action, index, expected in [("next", None, 1), ("repeat", None, 1),
                                    ("previous", None, 0), ("goto", 2, 2)]:
        assert await narrator.handle_control(action, index)
        current = await event(events, "focus", expected)
        assert current.speech_id != old.speech_id
        narrator.playback_finished(old.speech_id)
        assert events.empty()
        old = current
    assert not await narrator.handle_control("goto", 9)
    narrator.pause()
    narrator.playback_finished(old.speech_id)
    await narrator.close()
    assert events.empty()


@pytest.mark.asyncio
async def test_replaced_plan_never_advances_stale_tour(tour, session):
    narrator, events = tour
    await narrator.start()
    old = await event(events, "focus", 0)
    session.itinerary = dict(session.itinerary, itinerary_id="replacement")
    narrator.playback_finished(old.speech_id)
    await asyncio.sleep(0.01)
    assert events.empty()
    await narrator.close()


@pytest.mark.asyncio
async def test_unavailable_language_model_speaks_structured_facts(session):
    calls = asyncio.Queue()

    async def speak(focus, text):
        await calls.put(text)

    render = AsyncMock(side_effect=RuntimeError("offline"))
    narrator = ItineraryNarrator(session, speak=speak, done=AsyncMock(), interrupt=AsyncMock(),
                                 render=render, retriever=CorpusPassages(ROOT / "data/corpus/raw"))
    await narrator.start()
    text = await asyncio.wait_for(calls.get(), 2)
    assert "09:00" in text and "Koutoubia Mosque" in text
    render.assert_awaited_once()
    await narrator.close()
