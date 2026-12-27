import asyncio
import uuid
from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessageChunk
from pipecat.frames.frames import OutputTransportMessageFrame
from qdrant_client.models import PointStruct

from src.knowledge.retriever import KnowledgeRetriever
from src.knowledge.store import COLLECTION, KnowledgeStore
from src.pipeline.langgraph_processor import LanggraphProcessor
from src.pipeline.session_context import SessionContext
from src.rag import tools_knowledge


class AgentDouble:
    async def astream(self, state_update, config, stream_mode):
        # Deliberately inject a stale city argument, as a model can do.
        result = await tools_knowledge.search_knowledge.ainvoke({
            "type": "tool_call", "id": uuid.uuid4().hex, "name": "search_knowledge",
            "args": {"query": "history, monuments and traditional food", "city_id": "fes"},
        })
        yield result, {}
        yield AIMessageChunk(content=result.content), {}


class VoiceTurn(LanggraphProcessor):
    def __init__(self, session):
        super().__init__(AgentDouble(), session=session)
        self.events = []

    async def push_frame(self, frame, direction=None):
        if isinstance(frame, OutputTransportMessageFrame):
            self.events.append(frame.message)

    async def ask(self, query):
        self.events.clear()
        await self._handle_conversation(query)
        return [event for event in self.events if event["type"] == "sources"]


@pytest.fixture
def corpus(monkeypatch):
    store = KnowledgeStore(":memory:", 2)
    store.ensure()
    # Fez wins globally, so Marrakech requires the metadata filter.
    store.client.upsert(COLLECTION, [
        PointStruct(id=i, vector=vector, payload={
            "city_id": city, "text": f"Facts about {city}", "title": city,
            "source_url": f"https://example.org/{city}", "license": "CC BY-SA", "lang": "en",
        })
        for i, (city, vector) in enumerate([("fes", [1., 0.]), ("marrakech", [0.9, 0.1])])
    ])
    embedder = SimpleNamespace(embed_query=lambda query: [1., 0.])
    monkeypatch.setattr(tools_knowledge, "_retriever", KnowledgeRetriever(embedder, store))


@pytest.mark.parametrize(("language", "questions"), [
    ("en", ("Tell me about Marrakech.", "What monuments should I visit there?",
            "Now tell me about Fez.", "What about its traditional food?", "Tell me about Agadir.")),
    ("fr", ("Parle-moi de Marrakech.", "Quels monuments visiter là-bas ?",
            "Parle-moi maintenant de Fès.", "Et sa cuisine traditionnelle ?", "Parle-moi d’Agadir.")),
    ("ar", ("حدثني عن مراكش.", "ما المعالم التي أزورها هناك؟",
            "حدثني الآن عن فاس.", "ماذا عن أكلها التقليدي؟", "حدثني عن أغادير.")),
])
async def test_switch_follow_ups_and_abstention(corpus, language, questions):
    voice = VoiceTurn(SessionContext("session", language=language))
    for question, city in zip(questions[:-1], ("marrakech", "marrakech", "fes", "fes"), strict=True):
        sources, = await voice.ask(question)
        assert [item["title"] for item in sources["items"]] == [city]
        assert f"https://example.org/{city}" in "".join(
            event["text"] for event in voice.events if event["type"] == "llm_chunk"
        )
    assert await voice.ask(questions[-1]) == []
    assert voice._session.destination_ids == ("agadir",)


async def test_concurrent_sessions_with_same_participant(corpus):
    first = VoiceTurn(SessionContext("first", participant_id="shared"))
    second = VoiceTurn(SessionContext("second", participant_id="shared"))
    await asyncio.gather(first.ask("Marrakech"), second.ask("Fez"))
    results = await asyncio.gather(first.ask("What about its food?"), second.ask("And its food?"))
    assert [events[0]["items"][0]["title"] for events in results] == ["marrakech", "fes"]


async def test_city_overview_supplies_grounding_before_first_model_call(corpus):
    class OverviewAgent:
        async def astream(self, state_update, config, stream_mode):
            question, request, result = state_update["messages"]
            assert "corpus lookup already supplied" in question.content
            assert request.tool_calls[0]["id"] == result.tool_call_id
            assert result.name == "search_knowledge"
            assert "Facts about marrakech" in result.content
            yield AIMessageChunk(content="According to the corpus, here is Marrakech."), {}

    voice = VoiceTurn(SessionContext("overview"))
    voice._graph = OverviewAgent()
    voice._prefetch_overviews = True
    sources, = await voice.ask("Tell me about Marrakech.")
    assert [item["title"] for item in sources["items"]] == ["marrakech"]
