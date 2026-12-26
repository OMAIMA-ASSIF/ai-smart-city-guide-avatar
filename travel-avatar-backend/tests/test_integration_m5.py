"""Integration M5 : photo -> preferences -> itineraire avec les vrais modules et memoire persistante."""

from __future__ import annotations

import asyncio
import base64
from datetime import date
from typing import Annotated, TypedDict

import pytest
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from pipecat.frames.frames import OutputTransportMessageFrame, TTSSpeakFrame, TextFrame

from src.db.checkpointer import get_checkpointer
from src.pipeline.connection_manager import ConnectionManager
from src.pipeline.langgraph_processor import LanggraphProcessor
from src.pipeline.messages import MessageType
from src.pipeline.runner import BotRunner
from src.pipeline.session_context import SessionContext, sessions
from src.rag.tools_itinerary import PlanInput, plan_itinerary
from src.vision.registry import LandmarkRegistry
from src.vision.schemas import LandmarkCandidate, RecognitionResult, Thresholds

REGISTRY = LandmarkRegistry.from_file()
THRESHOLDS = Thresholds(hi=0.45, lo=0.40, margin=0.03)


def _recognition(status="recognized", lang="fr") -> RecognitionResult:
    ids = ["koutoubia", "bahia-palace", "bab-agnaou"]
    top_k = [
        LandmarkCandidate(id=i, name=REGISTRY.get(i).name_for(lang), score=0.5 - 0.03 * n)
        for n, i in enumerate(ids)
    ]
    return RecognitionResult(
        status=status,
        landmark=REGISTRY.get("koutoubia") if status == "recognized" else None,
        top_k=top_k,
        thresholds=THRESHOLDS,
        latency_ms=7,
    )


class FakeRecognizer:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def identify(self, image_bytes: bytes, lang: str = "en") -> RecognitionResult:
        self.calls.append(lang)
        return _recognition("recognized", lang)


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

    async def wait_message(self, msg_type: str, count: int = 1, timeout: float = 5.0) -> list[dict]:
        async def waiter():
            while len(self.messages(msg_type)) < count:
                await asyncio.sleep(0.01)
            return self.messages(msg_type)

        return await asyncio.wait_for(waiter(), timeout)


class FakeGraph:
    """Graphe de test : un resultat d'outil plan_itinerary puis un chunk de reponse."""

    def __init__(self, artifact: dict) -> None:
        self.artifact = artifact
        self.calls: list[tuple[dict, dict]] = []
        self.chunks = [
            ToolMessage(content="resume", artifact=artifact, name="plan_itinerary", tool_call_id="call-1"),
            AIMessageChunk(content='Voici votre **itineraire** a 09:00 : 200 MAD & "guide".'),
        ]

    async def astream(self, state_update, config, stream_mode="messages"):
        self.calls.append((state_update, config))
        for chunk in self.chunks:
            yield chunk, {"langgraph_node": "agent"}


class RecordingProcessor(LanggraphProcessor):
    def __init__(self, *args, task: FakeTask | None = None, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.pushed: list = []
        self._task = task

    async def push_frame(self, frame, direction=None) -> None:
        self.pushed.append(frame)
        # Simule le transport : les messages sortants arrivent au client.
        if self._task is not None and isinstance(frame, OutputTransportMessageFrame):
            await self._task.queue_frame(frame)


class _State(TypedDict):
    messages: Annotated[list, add_messages]


async def test_checkpointer_persists_conversation_across_restarts(tmp_path):
    path = tmp_path / "checkpoints.sqlite"

    def build():
        builder = StateGraph(_State)
        builder.add_node("echo", lambda state: {"messages": [AIMessage(content="ok")]})
        builder.add_edge(START, "echo")
        builder.add_edge("echo", END)
        return builder

    config = {"configurable": {"thread_id": "thread-1"}}
    async with get_checkpointer(path) as saver:
        graph = build().compile(checkpointer=saver)
        result = await graph.ainvoke({"messages": [HumanMessage(content="premier")]}, config)
        assert len(result["messages"]) == 2

    # Nouveau context/processus simule : le thread est relu depuis SQLite.
    async with get_checkpointer(path) as saver:
        graph = build().compile(checkpointer=saver)
        result = await graph.ainvoke({"messages": [HumanMessage(content="second")]}, config)
        contents = [m.content for m in result["messages"]]
        assert contents == ["premier", "ok", "second", "ok"]


async def test_photo_preferences_itinerary_through_pipeline():
    session_id = "it-1"
    session = sessions.get_or_create(session_id, language="en", participant_id="p1")
    recognizer = FakeRecognizer()
    runner = BotRunner(ConnectionManager(), recognizer=recognizer)
    task = FakeTask()
    runner._tasks[session_id] = task
    narrator = runner._make_narrator(session)
    runner._narrators[session_id] = narrator
    try:
        # 1. Photo (M1) : morceau -> assemblage -> choix de langue de session -> reponse.
        payload = b"\xff\xd8\xff" + b"photo" * 50
        await runner.router.route(
            {
                "type": "image_chunk",
                "session_id": session_id,
                "image_id": "img-1",
                "index": 0,
                "total": 1,
                "chunk": base64.b64encode(payload).decode(),
            },
            session,
        )
        assert recognizer.calls == ["en"]
        landmark_messages = task.messages(MessageType.LANDMARK_RESULT)
        assert len(landmark_messages) == 1
        assert landmark_messages[0]["status"] == "recognized"
        assert landmark_messages[0]["landmark"]["id"] == "koutoubia"
        assert session.landmark["status"] == "recognized"
        assert any(isinstance(f, TTSSpeakFrame) and "recognize" in f.text for f in task.frames)

        # 2. Preferences (M4) : mises a jour de la session et de sa langue.
        await runner.router.route(
            {
                "type": "preferences",
                "city_ids": ["marrakech"],
                "days": 1,
                "hours_per_day": 4,
                "language": "fr",
            },
            session,
        )
        assert session.preferences["city_ids"] == ["marrakech"]
        assert session.language == "fr"

        # 3. L'outil M3 planifie avec les preferences de la session et son thread.
        _summary, artifact = plan_itinerary.func(
            {"configurable": {"thread_id": session_id}},
            PlanInput(city_ids=["marrakech"], days=1, hours_per_day=4),
            date(2026, 12, 26),
        )
        assert session.itinerary == artifact
        assert artifact["days"][0]["steps"]

        # 4. L'agent (sortie d'outil) -> tool_events -> itinerary_data -> narrateur -> step_focus.
        graph = FakeGraph(artifact)
        processor = RecordingProcessor(
            graph,
            language="fr",
            lead_id=session_id,
            session=session,
            on_itinerary=lambda _payload: narrator.start(),
            on_voice_control=narrator.handle_control,
            task=task,
        )
        await processor._process_text_input("Prepare mon itineraire a Marrakech")

        assert graph.calls, "le graphe doit etre appele"
        state_update, config = graph.calls[0]
        assert config["configurable"]["thread_id"] == session_id
        question = state_update["messages"][0]
        assert isinstance(question, HumanMessage)
        assert "[Lieu reconnu :" in question.content

        itinerary_messages = task.messages(MessageType.ITINERARY_DATA)
        assert len(itinerary_messages) == 1
        assert itinerary_messages[0]["itinerary_id"] == artifact["itinerary_id"]

        # Nettoyage TTS (M2) : heures, prix et & conserves dans llm_chunk / TextFrame.
        chunks = task.messages(MessageType.LLM_CHUNK)
        assert chunks and "09:00" in chunks[-1]["text"] and "200 MAD &" in chunks[-1]["text"]
        assert any(isinstance(f, TextFrame) and "09:00" in f.text for f in processor.pushed)

        focus = (await task.wait_message(MessageType.STEP_FOCUS))[0]
        assert focus["index"] == 0 and focus["itinerary_id"] == artifact["itinerary_id"]
        assert any(isinstance(f, TTSSpeakFrame) and f.text for f in task.frames)

        # 5. Fin de lecture TTS -> step_done (M3).
        narrator.playback_finished(focus["speech_id"])
        done = (await task.wait_message(MessageType.STEP_DONE))[0]
        assert done["itinerary_id"] == artifact["itinerary_id"] and done["index"] == 0
    finally:
        await narrator.close()
        runner._cleanup(session)
        assert sessions.get(session_id) is None
