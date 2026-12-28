"""Scenario de demonstration obligatoire (guide, section 7) avec services externes simules.

Deroule : preferences -> photo (M1) -> corpus source (M2) -> itineraire (M3)
-> narration de chaque etape avec step_focus / step_done (M3 -> client).
"""

from __future__ import annotations

import asyncio
import base64
import json
from datetime import date
from pathlib import Path

import pytest
from langchain_core.messages import AIMessageChunk, HumanMessage, ToolMessage
from pipecat.frames.frames import InterruptionFrame, OutputTransportMessageFrame, TTSSpeakFrame, TextFrame

from src.knowledge.schemas import RetrievedPassage
from src.pipeline import tool_events
from src.pipeline.connection_manager import ConnectionManager
from src.pipeline.langgraph_processor import LanggraphProcessor
from src.pipeline.messages import MessageType
from src.pipeline.runner import BotRunner
from src.pipeline.session_context import sessions
from src.rag.tools_itinerary import plan_itinerary
from src.rag.tools_knowledge import search_knowledge, set_retriever
from src.vision.registry import LandmarkRegistry
from src.vision.schemas import LandmarkCandidate, RecognitionResult, Thresholds

REGISTRY = LandmarkRegistry.from_file()
THRESHOLDS = Thresholds(hi=0.45, lo=0.40, margin=0.03)
IDS = ["koutoubia", "bahia-palace", "bab-agnaou"]


def _recognition(status: str, lang: str) -> RecognitionResult:
    top_k = [
        LandmarkCandidate(id=i, name=REGISTRY.get(i).name_for(lang), score=0.5 - 0.03 * n)
        for n, i in enumerate(IDS)
    ]
    return RecognitionResult(
        status=status,
        landmark=REGISTRY.get("koutoubia") if status == "recognized" else None,
        top_k=top_k,
        thresholds=THRESHOLDS,
        latency_ms=11,
    )


class FakeRecognizer:
    def __init__(self, status: str = "recognized") -> None:
        self.status = status
        self.calls: list[str] = []

    def identify(self, image_bytes: bytes, lang: str = "en") -> RecognitionResult:
        self.calls.append(lang)
        return _recognition(self.status, lang)


class FakeRetriever:
    """Retriever M2 simule : renvoie un passage source sur la Koutoubia."""

    PASSAGE = RetrievedPassage(
        text="La mosquee Koutoubia fut edifiee au XIIe siecle a Marrakech.",
        score=0.94,
        title="Koutoubia : histoire et architecture",
        source_url="https://example.org/corpus/koutoubia",
        license="CC BY-SA 4.0",
        lang="fr",
        landmark_id="koutoubia",
    )

    def __init__(self) -> None:
        self.queries: list[dict] = []

    def search(self, query, lang="fr", landmark_id=None, city_id=None, k=4):
        self.queries.append({"query": query, "lang": lang, "landmark_id": landmark_id, "city_id": city_id})
        if landmark_id in (None, "koutoubia"):
            return [self.PASSAGE]
        return []

    @staticmethod
    def to_context(passages) -> str:
        return "\n".join(
            f"[{i}] {p.title} ({p.source_url}) : {p.text}" for i, p in enumerate(passages, 1)
        )


class FakeTask:
    def __init__(self) -> None:
        self.frames: list = []
        self.cancelled = False

    async def queue_frame(self, frame) -> None:
        self.frames.append(frame)

    async def queue_frames(self, frames) -> None:
        self.frames.extend(frames)

    async def cancel(self) -> None:
        self.cancelled = True

    def messages(self, msg_type: str) -> list[dict]:
        return [
            f.message
            for f in self.frames
            if isinstance(f, OutputTransportMessageFrame) and f.message.get("type") == msg_type
        ]

    async def wait_messages(self, msg_type: str, count: int, timeout: float = 5.0) -> list[dict]:
        async def waiter():
            while len(self.messages(msg_type)) < count:
                await asyncio.sleep(0.01)
            return self.messages(msg_type)

        return await asyncio.wait_for(waiter(), timeout)


class FakeAgentGraph:
    """Agent simule : outil corpus, outil itineraire, puis reponse nettoyee pour le TTS."""

    def __init__(self, sources_context: str, artifact: dict) -> None:
        self.calls: list[tuple[dict, dict]] = []
        self.chunks = [
            ToolMessage(content=sources_context, name="search_knowledge", tool_call_id="call-search"),
            ToolMessage(content="resume", artifact=artifact, name="plan_itinerary", tool_call_id="call-plan"),
            AIMessageChunk(content="La Koutoubia date du XIIe siecle. Voici votre **itineraire** : 09:00 & 200 MAD."),
        ]

    async def astream(self, state_update, config, stream_mode="messages"):
        self.calls.append((state_update, config))
        for chunk in self.chunks:
            yield chunk, {}


class RecordingProcessor(LanggraphProcessor):
    def __init__(self, *args, task: FakeTask | None = None, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.pushed: list = []
        self._fake_task = task

    async def push_frame(self, frame, direction=None) -> None:
        self.pushed.append(frame)
        if self._fake_task is not None and isinstance(frame, OutputTransportMessageFrame):
            await self._fake_task.queue_frame(frame)


async def _send_image(router, session_id: str, image_id: str = "photo-koutoubia") -> None:
    payload = b"\xff\xd8\xff" + b"photo" * 100
    encoded = base64.b64encode(payload).decode()
    half = len(encoded) // 2
    for index, chunk in enumerate((encoded[:half], encoded[half:])):
        await router.route(
            {
                "type": "image_chunk",
                "session_id": session_id,
                "image_id": image_id,
                "index": index,
                "total": 2,
                "chunk": chunk,
            },
            sessions.get(session_id),
        )


@pytest.fixture
def demo_session():
    session_id = "demo-e2e-fr"
    session = sessions.get_or_create(session_id, language="en", participant_id="visiteur-1")
    yield session
    sessions.remove(session_id)


@pytest.fixture
def restore_retriever():
    yield
    set_retriever(None)


async def test_demo_scenario_photo_corpus_itinerary_and_narration(demo_session, restore_retriever):
    session = demo_session
    recognizer = FakeRecognizer("recognized")
    retriever = FakeRetriever()
    runner = BotRunner(ConnectionManager(), recognizer=recognizer, retriever=retriever)
    task = FakeTask()
    runner._tasks[session.session_id] = task
    narrator = runner._make_narrator(session)
    runner._narrators[session.session_id] = narrator

    try:
        # 1. L'utilisateur choisit ses preferences (langue fr, 1 jour a Marrakech) puis presente une photo.
        await runner.router.route(
            {
                "type": "preferences",
                "city_ids": ["marrakech"],
                "days": 1,
                "hours_per_day": 4,
                "interests": ["history", "architecture"],
                "language": "fr",
            },
            session,
        )
        assert session.language == "fr" and session.preferences["city_ids"] == ["marrakech"]

        await _send_image(runner.router, session.session_id)
        assert recognizer.calls == ["fr"]  # la langue choisie est transmise a M1
        landmark = task.messages(MessageType.LANDMARK_RESULT)[0]
        assert landmark["type"] == MessageType.LANDMARK_RESULT
        assert landmark["status"] == "recognized" and landmark["landmark"]["id"] == "koutoubia"
        assert task.messages(MessageType.LANDMARK_RESULT)[0]["image_id"] == "photo-koutoubia"
        assert any(isinstance(f, TTSSpeakFrame) and "Marrakech" in f.text for f in task.frames)

        # 2. L'agent verifie dans le corpus (M2) et prepare les sources.
        set_retriever(retriever)
        sources_context = search_knowledge.func("Histoire de la Koutoubia", "koutoubia")
        assert "Koutoubia" in sources_context
        assert retriever.queries[-1]["landmark_id"] == "koutoubia"

        # 3. L'itineraire (M3) est calcule depuis les preferences de la session.
        _summary, artifact = plan_itinerary.func(
            {"configurable": {"thread_id": session.session_id}}, None, date(2026, 12, 26)
        )
        steps = [(day, step) for day in artifact["days"] for step in day["steps"]]
        assert artifact["days"][0]["city_id"] == "marrakech" and steps
        assert session.itinerary == artifact

        # 4. Sorties de l'agent -> tool_events -> messages client + narration.
        graph = FakeAgentGraph(sources_context, artifact)
        processor = RecordingProcessor(
            graph,
            language="fr",
            lead_id=session.session_id,
            session=session,
            on_itinerary=lambda _payload: narrator.start(),
            on_voice_control=narrator.handle_control,
            task=task,
        )
        await processor._process_text_input("Que sais-tu de ce lieu ? Prepare mon itineraire.")

        state_update, config = graph.calls[0]
        assert config["configurable"]["thread_id"] == session.session_id
        question = state_update["messages"][0]
        assert isinstance(question, HumanMessage)
        assert "[Lieu reconnu :" in question.content  # indice M2 en francais

        sources = task.messages(MessageType.SOURCES)
        assert len(sources) == 1 and sources[0]["answer_id"].startswith("ans-")
        assert sources[0]["items"][0]["source_url"] == FakeRetriever.PASSAGE.source_url
        assert sources[0]["items"][0]["license"] == "CC BY-SA 4.0"

        itineraries = task.messages(MessageType.ITINERARY_DATA)
        assert len(itineraries) == 1 and itineraries[0]["itinerary_id"] == artifact["itinerary_id"]

        chunks = task.messages(MessageType.LLM_CHUNK)
        assert chunks and "09:00 & 200 MAD" in chunks[-1]["text"]
        assert any(isinstance(f, TextFrame) and "**" not in f.text for f in processor.pushed)
        assert len(task.messages(MessageType.LLM_COMPLETE)) == 1

        # 5. L'avatar commente chaque etape : step_focus -> lecture TTS -> step_done.
        for i, (day, step) in enumerate(steps):
            focus = (await task.wait_messages(MessageType.STEP_FOCUS, i + 1))[-1]
            assert focus["itinerary_id"] == artifact["itinerary_id"]
            assert focus["day"] == day["day"] and focus["index"] == step["index"]
            assert focus["poi_id"] == step["poi"]["id"]
            assert focus["lat"] == step["poi"]["lat"] and focus["lng"] == step["poi"]["lng"]
            assert focus["gesture"] == "point"
            if i > 0:
                assert len(task.messages(MessageType.STEP_DONE)) == i

            speach = [
                f.text for f in task.frames
                if isinstance(f, TTSSpeakFrame) and step["poi"]["name"] in f.text
            ]
            assert speach, "la narration de l'etape doit etre envoyee au TTS"

            narrator.playback_finished(focus["speech_id"])
            done = (await task.wait_messages(MessageType.STEP_DONE, i + 1))[-1]
            assert done["itinerary_id"] == artifact["itinerary_id"]
            assert done["index"] == focus["index"]

        assert tool_events.dispatch("search_knowledge", sources_context) == []  # sources consommees une fois
    finally:
        await narrator.close()
        runner._cleanup(session)


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
async def test_demo_scenario_abstains_with_top_three_candidates(lang):
    """Etape 2 : si le lieu est incertain, M1 s'abstient et propose le top-3 dans la langue choisie."""
    session_id = f"demo-e2e-{lang}"
    session = sessions.get_or_create(session_id, language=lang, participant_id=f"visiteur-{lang}")
    runner = BotRunner(ConnectionManager(), recognizer=FakeRecognizer("uncertain"))
    task = FakeTask()
    runner._tasks[session_id] = task
    try:
        await _send_image(runner.router, session_id, image_id="photo-ambigue")
        landmark = task.messages(MessageType.LANDMARK_RESULT)[0]
        assert landmark["status"] == "uncertain"
        assert landmark["landmark"] is None
        assert len(landmark["top_k"]) == 3
        assert {c["id"] for c in landmark["top_k"]} == set(IDS)
        assert all(c["name"] for c in landmark["top_k"])

        # La phrase parlee cite les candidats et reste prudente.
        spoken = [f.text for f in task.frames if isinstance(f, TTSSpeakFrame)]
        assert len(spoken) == 1
        assert any(c["name"] in spoken[0] for c in landmark["top_k"])
        assert "Do not assert" in session.landmark_hint()
        assert session.language == lang
    finally:
        runner._cleanup(session)


async def test_demo_scenario_unknown_landmark_abstains():
    """Etape 2 : lieu inconnu -> M1 s'abstient sans inventer de top-3 parle."""
    session_id = "demo-e2e-unknown"
    session = sessions.get_or_create(session_id, language="fr", participant_id="visiteur-x")
    runner = BotRunner(ConnectionManager(), recognizer=FakeRecognizer("unknown"))
    task = FakeTask()
    runner._tasks[session_id] = task
    try:
        await _send_image(runner.router, session_id, image_id="photo-inconnue")
        landmark = task.messages(MessageType.LANDMARK_RESULT)[0]
        assert landmark["status"] == "unknown"
        assert landmark["landmark"] is None
        assert landmark["image_id"] == "photo-inconnue"
        assert "could not be identified" in session.landmark_hint()
        spoken = [f.text for f in task.frames if isinstance(f, TTSSpeakFrame)]
        assert len(spoken) == 1 and "reconnais" in spoken[0]
    finally:
        runner._cleanup(session)


async def test_demo_scenario_step_control_next_previous_goto():
    """Etape 5 : l'utilisateur pilote la visite (next, previous, goto, borne ignoree)."""
    fixture = Path(__file__).resolve().parents[3] / "docs/fixtures/itinerary.sample.json"
    session_id = "demo-e2e-controls"
    session = sessions.get_or_create(session_id, language="fr", participant_id="visiteur-c")
    session.itinerary = json.loads(fixture.read_text(encoding="utf-8"))
    runner = BotRunner(ConnectionManager())
    task = FakeTask()
    runner._tasks[session_id] = task
    narrator = runner._make_narrator(session)
    runner._narrators[session_id] = narrator
    try:
        await narrator.start()
        first = (await task.wait_messages(MessageType.STEP_FOCUS, 1))[-1]
        assert first["index"] == 0 and session.step_index == 0

        await runner.router.route({"type": "step_control", "action": "next"}, session)
        second = (await task.wait_messages(MessageType.STEP_FOCUS, 2))[-1]
        assert second["index"] == 1 and session.step_index == 1
        assert any(isinstance(f, InterruptionFrame) for f in task.frames)

        await runner.router.route({"type": "step_control", "action": "previous"}, session)
        third = (await task.wait_messages(MessageType.STEP_FOCUS, 3))[-1]
        assert third["index"] == 0 and session.step_index == 0

        await runner.router.route({"type": "step_control", "action": "goto", "index": 2}, session)
        fourth = (await task.wait_messages(MessageType.STEP_FOCUS, 4))[-1]
        assert fourth["index"] == 2 and session.step_index == 2

        # Index hors bornes : ignore par le narrateur et l'index courant reste valide.
        await runner.router.route({"type": "step_control", "action": "goto", "index": 9}, session)
        await asyncio.sleep(0.05)
        assert session.step_index == 2
        assert len(task.messages(MessageType.STEP_FOCUS)) == 4
    finally:
        await narrator.close()
        runner._cleanup(session)


@pytest.mark.parametrize(
    ("start_lang", "message", "expected_lang", "expected_hint"),
    [
        ("fr", "Où est la mosquée ?", "fr", "[Lieu reconnu :"),
        ("fr", "Where is the mosque?", "en", "[Recognized place:"),
        ("fr", "أين يقع المسجد؟", "ar", "[المكان المعروف:"),
    ],
)
async def test_conversation_auto_detects_language_and_hint(
    start_lang, message, expected_lang, expected_hint
):
    """Conversation simulee fr/en/ar : la langue du message met a jour la session et l'indice M2."""
    from src.pipeline.landmark_handler import to_landmark_result

    class SimpleGraph:
        def __init__(self):
            self.calls = []

        async def astream(self, state_update, config, stream_mode="messages"):
            self.calls.append((state_update, config))
            yield AIMessageChunk(content="ok"), {}

    session_id = f"demo-e2e-lang-{expected_lang}"
    session = sessions.get_or_create(session_id, language=start_lang, participant_id="visiteur-lang")
    try:
        session.landmark = to_landmark_result(
            _recognition("recognized", expected_lang), "photo-koutoubia"
        ).model_dump(mode="json")
        graph = SimpleGraph()
        processor = RecordingProcessor(graph, language=start_lang, session=session)
        await processor._process_text_input(message)

        assert session.language == expected_lang
        question = graph.calls[0][0]["messages"][0]
        assert isinstance(question, HumanMessage)
        assert expected_hint in question.content
    finally:
        sessions.remove(session_id)
