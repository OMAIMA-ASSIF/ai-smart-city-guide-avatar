"""Observabilite des latences par tour de parole (M5).

`LatencyObserver` est un observateur Pipecat non intrusif qui mesure, pour chaque
tour utilisateur, le temps passe dans chaque etape :

- `stt_ms` : fin de parole utilisateur -> transcription finale ;
- `llm_first_ms` : transcription finale -> premier texte du LLM ;
- `tts_ms` : premier texte LLM -> premier chunk audio TTS ;
- `video_ms` : premier chunk audio TTS -> premiere image video de l'avatar.

Les mesures sont exprimees en millisecondes a partir de l'horloge des frames
(`FramePushed.timestamp`, en nanosecondes). Chaque tour termine est ecrit dans
`SessionLog.latency_json` et, si une cle LangSmith est configuree, envoye a
LangSmith dans un run `latency.turn`. Les erreurs de persistance ou de trace ne
doivent jamais interrompre le pipeline.
"""

from __future__ import annotations

import asyncio
import inspect
import os
from collections import deque
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from math import ceil, floor
from typing import Any, Awaitable, Callable, Optional, Sequence
from uuid import uuid4

from loguru import logger
from pipecat.frames.frames import (
    AggregatedTextFrame,
    BotStoppedSpeakingFrame,
    CancelFrame,
    EndFrame,
    Frame,
    InterimTranscriptionFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    MetricsFrame,
    OutputImageRawFrame,
    TTSSpeakFrame,
    TTSTextFrame,
    TTSAudioRawFrame,
    TextFrame,
    TranscriptionFrame,
    UserStoppedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.metrics.metrics import TTFBMetricsData
from pipecat.observers.base_observer import BaseObserver, FramePushed
from pipecat.processors.frame_processor import FrameDirection

NS_PER_MS = 1_000_000
STAGES = ("stt_ms", "llm_first_ms", "tts_ms", "video_ms")


@dataclass
class TurnLatency:
    """Latences d'un tour de parole, en millisecondes."""

    turn: int
    language: str
    stt_ms: Optional[float] = None
    llm_first_ms: Optional[float] = None
    tts_ms: Optional[float] = None
    video_ms: Optional[float] = None
    total_ms: Optional[float] = None
    recorded_at: str = ""
    transcript_to_backend_ms: Optional[float] = None
    backend_response_ms: Optional[float] = None
    cartesia_first_chunk_ms: Optional[float] = None
    first_server_audio_ms: Optional[float] = None
    server_playback_complete_ms: Optional[float] = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def percentile(values: Sequence[float], q: float) -> float:
    """Percentile par interpolation lineaire entre rangs voisins (q dans [0, 100])."""
    data = sorted(float(v) for v in values)
    if not data:
        raise ValueError("percentile() attend au moins une valeur")
    if not 0 <= q <= 100:
        raise ValueError("q doit etre compris entre 0 et 100")
    if len(data) == 1:
        return data[0]
    position = (len(data) - 1) * q / 100.0
    low, high = floor(position), ceil(position)
    if low == high:
        return data[int(low)]
    return data[int(low)] + (data[int(high)] - data[int(low)]) * (position - low)


def build_langsmith_client() -> Any | None:
    """Client LangSmith si la cle est configuree et le trace actif, sinon None."""
    api_key = os.getenv("LANGSMITH_API_KEY")
    tracing = os.getenv("LANGSMITH_TRACING", "").strip().lower()
    if not api_key or tracing in {"false", "0", "no", "off"}:
        return None
    try:
        from langsmith import Client

        return Client(api_key=api_key, timeout_ms=5000)
    except Exception as exc:  # pragma: no cover - depend de l'environnement
        logger.debug(f"LangSmith indisponible pour les latences : {exc}")
        return None


def record_langsmith_turn(
    client: Any,
    record: dict[str, Any],
    *,
    project_name: Optional[str] = None,
) -> None:
    """Envoie un tour termine a LangSmith comme run autonome deja clos."""
    if client is None:
        return
    end_time = datetime.now(timezone.utc)
    total_ms = float(record.get("total_ms") or 0.0)
    start_time = end_time - timedelta(milliseconds=total_ms)
    client.create_run(
        id=uuid4(),
        name="latency.turn",
        inputs={
            "session_id": record.get("session_id"),
            "turn": record.get("turn"),
            "language": record.get("language"),
        },
        outputs={
            key: record.get(key)
            for key in ("stt_ms", "llm_first_ms", "tts_ms", "video_ms", "total_ms")
        },
        run_type="chain",
        project_name=project_name or os.getenv("LANGSMITH_PROJECT", "morocco-travel-assistant"),
        start_time=start_time,
        end_time=end_time,
        tags=["latency", str(record.get("language") or "en")],
    )


def record_turn_latency(
    record: dict[str, Any],
    *,
    session_id: str,
    language: str = "en",
    user_id: Optional[int] = None,
    landmark_id: Optional[str] = None,
    itinerary_id: Optional[str] = None,
    db: Any = None,
) -> Any:
    """Ecrit un enregistrement de tour dans le SessionLog de la session."""
    from src.db import repositories as repo

    owned = db is None
    if owned:
        from src.db.session import SessionLocal

        db = SessionLocal()
    try:
        return repo.append_session_latency(
            db,
            session_id=session_id,
            record=record,
            language=language,
            user_id=user_id,
            landmark_id=landmark_id,
            itinerary_id=itinerary_id,
        )
    finally:
        if owned:
            db.close()


class LatencyObserver(BaseObserver):
    """Observateur Pipecat mesurant STT, premier LLM, TTS et video par tour."""

    def __init__(
        self,
        *,
        session_id: str,
        session: Any = None,
        language: str = "en",
        participant_id: str = "default",
        user_id: Optional[int] = None,
        persist: bool = True,
        on_turn: Optional[Callable[[TurnLatency], Any]] = None,
        langsmith_client: Any = None,
        langsmith_project: Optional[str] = None,
        auto_langsmith: bool = True,
    ) -> None:
        super().__init__()
        self.session_id = session_id
        self._session = session
        self._language = language
        self._participant_id = participant_id
        self._user_id = user_id
        self._persist = persist
        self._on_turn = on_turn
        self._langsmith_client = (
            langsmith_client
            if langsmith_client is not None
            else (build_langsmith_client() if auto_langsmith else None)
        )
        self._langsmith_project = langsmith_project

        self.turns: list[TurnLatency] = []
        self._pending_tasks: set[asyncio.Task] = set()

        self._turn_count = 0
        self._current_turn: Optional[int] = None
        self._user_stop_ns: Optional[int] = None
        self._transcript_ns: Optional[int] = None
        self._llm_first_ns: Optional[int] = None
        self._tts_ns: Optional[int] = None
        self._video_ns: Optional[int] = None
        self._backend_start_ns: Optional[int] = None
        self._backend_end_ns: Optional[int] = None
        self._playback_end_ns: Optional[int] = None
        self._cartesia_ms: Optional[float] = None

        self._seen_frames: set[int] = set()
        self._frame_history: deque[int] = deque(maxlen=1000)

    # ------------------------------------------------------------------ evenements
    async def on_push_frame(self, data: FramePushed) -> None:
        if data.direction != FrameDirection.DOWNSTREAM:
            return
        frame = data.frame
        if frame.id in self._seen_frames:
            return
        self._seen_frames.add(frame.id)
        self._frame_history.append(frame.id)
        if len(self._seen_frames) > len(self._frame_history):
            self._seen_frames = set(self._frame_history)

        if isinstance(frame, (EndFrame, CancelFrame)):
            await self._finalize_current_turn()
            return
        if isinstance(frame, (VADUserStoppedSpeakingFrame, UserStoppedSpeakingFrame)):
            await self._on_user_stopped(data.timestamp)
        elif isinstance(frame, TranscriptionFrame):
            self._on_transcription(data.timestamp, frame.text)
        elif isinstance(frame, LLMFullResponseStartFrame) and self._transcript_ns is not None:
            self._backend_start_ns = data.timestamp
        elif isinstance(frame, LLMFullResponseEndFrame) and self._backend_start_ns is not None:
            self._backend_end_ns = data.timestamp
        elif isinstance(frame, MetricsFrame) and self._llm_first_ns is not None:
            for metric in frame.data:
                if (self._cartesia_ms is None and isinstance(metric, TTFBMetricsData)
                        and metric.processor.startswith("CartesiaTTSService")):
                    self._cartesia_ms = round(metric.value * 1000, 2)
        elif isinstance(frame, BotStoppedSpeakingFrame) and self._tts_ns is not None:
            if self._backend_end_ns is not None:
                self._playback_end_ns = data.timestamp
                await self._finalize_current_turn()
        elif self._is_llm_text(frame):
            self._on_llm_text(data.timestamp, frame.text)
        elif isinstance(frame, TTSAudioRawFrame):
            self._on_tts_audio(data.timestamp)
        elif isinstance(frame, OutputImageRawFrame):
            await self._on_video_frame(data.timestamp)

    @staticmethod
    def _is_llm_text(frame: Frame) -> bool:
        if isinstance(frame, LLMTextFrame):
            return True
        if type(frame) is not TextFrame:
            return False
        return not isinstance(
            frame,
            (
                TranscriptionFrame,
                InterimTranscriptionFrame,
                AggregatedTextFrame,
                TTSTextFrame,
                TTSSpeakFrame,
                LLMFullResponseStartFrame,
            ),
        )

    async def _on_user_stopped(self, timestamp_ns: int) -> None:
        if self._current_turn is not None:
            has_measure = any(
                value is not None
                for value in (
                    self._transcript_ns,
                    self._llm_first_ns,
                    self._tts_ns,
                    self._video_ns,
                )
            )
            if not has_measure:
                # VAD et UserStoppedSpeaking peuvent arriver tous les deux pour un meme tour.
                return
            await self._finalize_current_turn()
        self._turn_count += 1
        self._current_turn = self._turn_count
        self._user_stop_ns = timestamp_ns
        self._transcript_ns = None
        self._llm_first_ns = None
        self._tts_ns = None
        self._video_ns = None

    def _on_transcription(self, timestamp_ns: int, text: str) -> None:
        if not (text or "").strip() or self._transcript_ns is not None:
            return
        if self._current_turn is None:
            # Entree texte sans VAD : on mesure LLM/TTS/video a partir de la transcription.
            self._turn_count += 1
            self._current_turn = self._turn_count
            self._user_stop_ns = None
        self._transcript_ns = timestamp_ns

    def _on_llm_text(self, timestamp_ns: int, text: str) -> None:
        if self._transcript_ns is None or self._llm_first_ns is not None:
            return
        if not (text or "").strip() or timestamp_ns < self._transcript_ns:
            return
        self._llm_first_ns = timestamp_ns

    def _on_tts_audio(self, timestamp_ns: int) -> None:
        if self._llm_first_ns is None or self._tts_ns is not None:
            return
        if timestamp_ns < self._llm_first_ns:
            return
        self._tts_ns = timestamp_ns

    async def _on_video_frame(self, timestamp_ns: int) -> None:
        if self._tts_ns is None or self._video_ns is not None:
            return
        if timestamp_ns < self._tts_ns:
            return
        self._video_ns = timestamp_ns
        await self._finalize_current_turn()

    # ------------------------------------------------------------------ finalisation
    @staticmethod
    def _delta_ms(start_ns: Optional[int], end_ns: Optional[int]) -> Optional[float]:
        if start_ns is None or end_ns is None:
            return None
        return round((end_ns - start_ns) / NS_PER_MS, 2)

    async def _finalize_current_turn(self) -> Optional[TurnLatency]:
        if self._current_turn is None:
            return None
        stt_ms = self._delta_ms(self._user_stop_ns, self._transcript_ns)
        llm_first_ms = self._delta_ms(self._transcript_ns, self._llm_first_ns)
        tts_ms = self._delta_ms(self._llm_first_ns, self._tts_ns)
        video_ms = self._delta_ms(self._tts_ns, self._video_ns)
        stages = [stt_ms, llm_first_ms, tts_ms, video_ms]
        if all(value is None for value in stages):
            self._reset_turn()
            return None

        language, landmark_id, itinerary_id, user_id = self._metadata()
        turn = TurnLatency(
            turn=self._current_turn,
            language=language,
            stt_ms=stt_ms,
            llm_first_ms=llm_first_ms,
            tts_ms=tts_ms,
            video_ms=video_ms,
            total_ms=round(sum(value for value in stages if value is not None), 2),
            recorded_at=datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            transcript_to_backend_ms=self._delta_ms(self._transcript_ns, self._backend_start_ns),
            backend_response_ms=self._delta_ms(self._backend_start_ns, self._backend_end_ns),
            cartesia_first_chunk_ms=self._cartesia_ms,
            first_server_audio_ms=self._delta_ms(self._user_stop_ns, self._tts_ns),
            server_playback_complete_ms=self._delta_ms(self._user_stop_ns, self._playback_end_ns),
        )
        self._reset_turn()
        self.turns.append(turn)
        record = {"session_id": self.session_id, **turn.to_dict()}
        logger.bind(voice_latency=record).info("voice_turn {}", record)

        if self._on_turn is not None:
            try:
                result = self._on_turn(turn)
                if inspect.isawaitable(result):
                    await result
            except Exception as exc:
                logger.warning(f"Callback de latence en erreur : {exc}")

        if self._persist:
            try:
                await asyncio.to_thread(
                    record_turn_latency,
                    record,
                    session_id=self.session_id,
                    language=language,
                    user_id=user_id,
                    landmark_id=landmark_id,
                    itinerary_id=itinerary_id,
                )
            except Exception as exc:
                logger.warning(f"Latence non enregistree dans SessionLog : {exc}")

        if self._langsmith_client is not None:
            task = asyncio.create_task(
                asyncio.to_thread(
                    record_langsmith_turn,
                    self._langsmith_client,
                    record,
                    project_name=self._langsmith_project,
                )
            )
            self._pending_tasks.add(task)
            task.add_done_callback(self._discard_task)
        return turn

    def _discard_task(self, task: asyncio.Task) -> None:
        self._pending_tasks.discard(task)
        if task.cancelled():
            return
        error = task.exception()
        if error is not None:
            logger.warning(f"Trace LangSmith de latence non envoyee : {error}")

    def _reset_turn(self) -> None:
        self._current_turn = None
        self._user_stop_ns = None
        self._transcript_ns = None
        self._llm_first_ns = None
        self._tts_ns = None
        self._video_ns = None
        self._backend_start_ns = None
        self._backend_end_ns = None
        self._playback_end_ns = None
        self._cartesia_ms = None

    def _metadata(self) -> tuple[str, Optional[str], Optional[str], Optional[int]]:
        session = self._session
        language = getattr(session, "language", None) or self._language
        landmark = getattr(session, "landmark", None)
        landmark_id = None
        if isinstance(landmark, dict):
            landmark_data = landmark.get("landmark") or {}
            if isinstance(landmark_data, dict):
                landmark_id = landmark_data.get("id")
        itinerary = getattr(session, "itinerary", None)
        itinerary_id = None
        if isinstance(itinerary, dict):
            itinerary_id = itinerary.get("itinerary_id")
        elif itinerary is not None:
            itinerary_id = getattr(itinerary, "itinerary_id", None)

        user_id = self._user_id
        if user_id is None:
            raw = getattr(session, "user_id", None)
            raw = raw if raw is not None else self._participant_id
            if isinstance(raw, int):
                user_id = raw
            elif isinstance(raw, str) and raw.isdigit():
                user_id = int(raw)
        return language, landmark_id, itinerary_id, user_id

    async def flush(self) -> Optional[TurnLatency]:
        """Finalise le tour en cours (meme incomplet) et l'enregistre."""
        return await self._finalize_current_turn()

    async def aclose(self) -> None:
        """Finalise le tour en cours et attend les envois LangSmith en arriere-plan."""
        await self.flush()
        while self._pending_tasks:
            await asyncio.gather(*list(self._pending_tasks), return_exceptions=True)
