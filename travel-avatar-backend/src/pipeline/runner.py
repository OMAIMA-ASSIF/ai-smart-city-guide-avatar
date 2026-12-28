"""Assemblage du pipeline Pipecat et routage des messages client (M5).

photo -> session_router -> landmark_handler (M1) -> landmark_result + phrase
preferences -> session_router -> session.preferences
texte -> agent LangGraph (M2/M3) -> plan_itinerary -> itinerary_data -> narrateur
step_control / commandes vocales -> ItineraryNarrator (M3) -> step_focus / step_done
"""

from __future__ import annotations

import json
from typing import Any, Optional

import aiohttp
from loguru import logger
from pipecat.frames.frames import (
    BotStoppedSpeakingFrame,
    InterruptionFrame,
    OutputTransportMessageFrame,
    TTSSpeakFrame,
)
from pipecat.observers.base_observer import BaseObserver, FramePushed
from pipecat.observers.loggers.user_bot_latency_log_observer import (
    UserBotLatencyLogObserver,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.frame_processor import FrameDirection
from pipecat.services.heygen.client import ServiceType
from pipecat.transports.base_transport import BaseTransport

from src.config import config
from src.knowledge.lang import LANG_PROFILES
from src.observability.latency import LatencyObserver
from src.pipeline.itinerary_narrator import ItineraryNarrator
from src.pipeline.landmark_handler import make_image_hook
from src.pipeline.messages import MessageType, StepDone, make_message
from src.pipeline.session_context import SessionContext, sessions
from src.pipeline.session_router import SessionRouter
from src.pipeline.spoken_messages import get_message
from src.pipeline.text_cleaner import clean_for_tts

from .connection_manager import ConnectionManager
from .service_factory import ServiceFactory
from .stt_forwared import STTForwarder


class _PlaybackObserver(BaseObserver):
    """Signale la fin de lecture TTS au narrateur de la session."""

    def __init__(self, on_stopped) -> None:
        super().__init__()
        self._on_stopped = on_stopped

    async def on_push_frame(self, data: FramePushed) -> None:
        if data.direction == FrameDirection.DOWNSTREAM and isinstance(
            data.frame, BotStoppedSpeakingFrame
        ):
            await self._on_stopped()


def _grounded_narration(script: Any, limit: int = 280) -> str:
    """Narration courte et ancrée : faits de l'étape + debut du premier passage."""
    passages = list(getattr(script, "passages", ()) or ())
    if not passages:
        return script.facts
    text = " ".join((getattr(passages[0], "text", "") or "").split())
    if not text:
        return script.facts
    excerpt = text[:limit]
    if len(text) > limit and " " in excerpt:
        excerpt = excerpt.rsplit(" ", 1)[0]
    return f"{script.facts} {excerpt}".strip()


class BotRunner:
    """Assemble le pipeline d'une connexion et execute l'agent sur une session."""

    def __init__(
        self,
        connection_manager: ConnectionManager,
        recognizer=None,
        router: Optional[SessionRouter] = None,
        retriever=None,
        planner=None,
        checkpointer=None,
    ):
        self.connection_manager = connection_manager
        self.recognizer = recognizer
        self.router = router or SessionRouter()
        self.retriever = retriever
        self.planner = planner
        self.checkpointer = checkpointer
        self.image_context: dict[str, Any] = {}
        self._tasks: dict[str, PipelineTask] = {}
        self._narrators: dict[str, ItineraryNarrator] = {}
        self._speech_ids: dict[str, str] = {}
        self.router.on_step_control = self._handle_step_control
        if recognizer is not None:
            self.router.on_image_ready = make_image_hook(recognizer, self._send)

    # ------------------------------------------------------------------ reponses client
    async def _send(
        self,
        session: SessionContext,
        message: Optional[dict[str, Any]],
        sentence: str,
    ) -> None:
        """Envoie un message au client puis fait dire `sentence` a l'avatar."""
        task = self._tasks.get(session.session_id)
        if task is None:
            logger.warning(f"Session {session.session_id} sans pipeline actif")
            return
        if message is not None:
            await task.queue_frame(OutputTransportMessageFrame(message=message))
        if sentence:
            lang = session.language if session.language in LANG_PROFILES else "en"
            await task.queue_frame(TTSSpeakFrame(clean_for_tts(sentence, lang).strip()))

    async def _handle_step_control(self, control, session: SessionContext) -> bool:
        narrator = self._narrators.get(session.session_id)
        if narrator is None:
            return False
        return bool(await narrator.handle_control(control.action, control.index))

    async def _on_bot_stopped_speaking(self, session_id: str) -> None:
        narrator = self._narrators.get(session_id)
        speech_id = self._speech_ids.get(session_id)
        if narrator is not None and speech_id:
            narrator.playback_finished(speech_id)

    def _make_narrator(self, session: SessionContext) -> ItineraryNarrator:
        session_id = session.session_id

        async def task() -> PipelineTask:
            return self._tasks[session_id]

        async def speak(focus, text: str) -> None:
            self._speech_ids[session_id] = focus.speech_id
            pipe = await task()
            await pipe.queue_frame(
                OutputTransportMessageFrame(
                    message=make_message(MessageType.STEP_FOCUS, focus)
                )
            )
            await pipe.queue_frame(TTSSpeakFrame(clean_for_tts(text, session.language)))

        async def done(focus) -> None:
            self._speech_ids.pop(session_id, None)
            payload = StepDone(itinerary_id=focus.itinerary_id, index=focus.index)
            pipe = await task()
            await pipe.queue_frame(
                OutputTransportMessageFrame(
                    message=make_message(MessageType.STEP_DONE, payload)
                )
            )

        async def interrupt() -> None:
            self._speech_ids.pop(session_id, None)
            pipe = await task()
            await pipe.queue_frame(InterruptionFrame())

        async def render(script, language: str):
            return _grounded_narration(script)

        return ItineraryNarrator(
            session,
            speak=speak,
            done=done,
            interrupt=interrupt,
            render=render,
            retriever=self.retriever,
        )

    # ------------------------------------------------------------------ pipeline
    def _create_pipeline_services(
        self,
        transport: BaseTransport,
        session: SessionContext,
        tts_service,
        heygen_service,
        narrator: ItineraryNarrator,
    ) -> list:
        _context, user_aggregator = ServiceFactory.create_user_aggregator()
        forwarder = STTForwarder()

        async def on_itinerary(_payload) -> None:
            await narrator.start()

        processor = ServiceFactory.create_llm_processor(
            language=session.language,
            participant_id=session.session_id,
            image_context=self.image_context,
            session=session,
            checkpointer=self.checkpointer,
            on_itinerary=on_itinerary,
            on_voice_control=narrator.handle_control,
        )
        services = [
            transport.input(),
            ServiceFactory.create_stt_service(session.language),
            forwarder,
            user_aggregator,
            processor,
            tts_service,
        ]
        if heygen_service is not None:
            services.append(heygen_service)
        services.append(transport.output())
        return services

    def _setup_turn_tracking(self, task: PipelineTask) -> None:
        turn_observer = task.turn_tracking_observer
        if not turn_observer:
            return

        @turn_observer.event_handler("on_turn_started")
        async def on_turn_started(observer, turn_number):
            logger.info(f"Turn {turn_number} started")

        @turn_observer.event_handler("on_turn_ended")
        async def on_turn_ended(observer, turn_number, duration, was_interrupted):
            status = "interrupted" if was_interrupted else "completed"
            logger.info(f"Turn {turn_number} {status} in {duration:.2f}s")

    def _setup_connection_handlers(
        self,
        transport: BaseTransport,
        task: PipelineTask,
        session: SessionContext,
        send_welcome: bool,
    ) -> None:
        @transport.event_handler("on_client_connected")
        async def on_client_connected(_transport, _client):
            logger.info(f"Client connected (session {session.session_id})")
            if send_welcome:
                lang = session.language if session.language in LANG_PROFILES else "en"
                await task.queue_frames(
                    [TTSSpeakFrame(clean_for_tts(get_message(lang, "welcome"), lang))]
                )

        @transport.event_handler("on_app_message")
        async def on_app_message(_transport, message, sender):
            if isinstance(message, bytes):
                message = message.decode("utf-8", errors="replace")
            if isinstance(message, str):
                try:
                    message = json.loads(message)
                except json.JSONDecodeError:
                    logger.warning("Message client non JSON ignore")
                    return
            if not isinstance(message, dict):
                return
            logger.debug(f"Message client: {message.get('type')}")
            await self.router.route(message, session)

        @transport.event_handler("on_client_disconnected")
        async def on_client_disconnected(_transport, _client):
            logger.info(f"Client disconnected (session {session.session_id})")
            await task.cancel()

    def _cleanup(self, session: SessionContext) -> None:
        session_id = session.session_id
        narrator = self._narrators.pop(session_id, None)
        self._speech_ids.pop(session_id, None)
        self._tasks.pop(session_id, None)
        self.router.assembler.drop_session(session_id)
        sessions.remove(session_id)
        return narrator

    async def run_bot(
        self,
        *,
        transport: BaseTransport,
        language: str = "en",
        audio_in_sample_rate: int = 16000,
        audio_out_sample_rate: int = 16000,
        send_welcome: bool = True,
        participant_id: str = "default",
        session_id: Optional[str] = None,
    ) -> None:
        """Execute le pipeline Pipecat pour une session WebRTC (ou autre transport)."""
        sid = session_id or participant_id or "default"
        lang = language if language in LANG_PROFILES else "en"
        session = sessions.get_or_create(sid, language=lang, participant_id=participant_id)
        narrator: Optional[ItineraryNarrator] = None
        latency_observer: Optional[LatencyObserver] = None

        async with aiohttp.ClientSession() as http_session:
            try:
                logger.info(
                    f"Starting bot with {transport.__class__.__name__} "
                    f"({audio_in_sample_rate}Hz, lang={session.language})"
                )
                tts_service = ServiceFactory.create_tts_service(session.language)
                if getattr(config, "AVATAR_VIDEO_ENABLED", True):
                    heygen_service = ServiceFactory.create_heygen_service(
                        service_type=ServiceType.INTERACTIVE_AVATAR, session=http_session
                    )
                else:
                    heygen_service = None
                    logger.info("Running audio-only WebRTC session (AVATAR_VIDEO_ENABLED=false)")
                narrator = self._make_narrator(session)
                self._narrators[session.session_id] = narrator
                latency_observer = LatencyObserver(
                    session_id=session.session_id,
                    session=session,
                    language=session.language,
                    participant_id=participant_id,
                )

                services = self._create_pipeline_services(
                    transport, session, tts_service, heygen_service, narrator
                )
                pipeline = Pipeline(services)
                task = PipelineTask(
                    pipeline=pipeline,
                    params=PipelineParams(
                        audio_in_sample_rate=audio_in_sample_rate,
                        audio_out_sample_rate=audio_out_sample_rate,
                        allow_interruptions=True,
                        enable_metrics=True,
                        enable_usage_metrics=True,
                    ),
                    enable_tracing=True,
                    enable_turn_tracking=True,
                    observers=[
                        UserBotLatencyLogObserver(),
                        _PlaybackObserver(
                            lambda: self._on_bot_stopped_speaking(session.session_id)
                        ),
                        latency_observer,
                    ],
                )
                self._tasks[session.session_id] = task

                self._setup_turn_tracking(task)
                self._setup_connection_handlers(transport, task, session, send_welcome)

                runner = PipelineRunner()
                await runner.run(task)
            except Exception as exc:
                logger.error(f"Error running bot: {exc}")
                raise
            finally:
                if latency_observer is not None:
                    try:
                        await latency_observer.aclose()
                    except Exception as exc:
                        logger.warning(f"Latency observer close failed: {exc}")
                closing = narrator or self._narrators.pop(session.session_id, None)
                if closing is not None:
                    try:
                        await closing.close()
                    except Exception as exc:
                        logger.warning(f"Narrator close failed: {exc}")
                self._cleanup(session)
