"""Service factory for creating and configuring all pipeline services."""

from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.services.groq.tts import GroqTTSService
from pipecat.transports.base_transport import TransportParams, BaseTransport
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.services.cartesia.stt import CartesiaSTTService, CartesiaLiveOptions
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.processors.aggregators.llm_response import (
    LLMUserContextAggregator,
    LLMUserAggregatorParams,
)
from pipecat.processors.aggregators.openai_llm_context import OpenAILLMContext
from pipecat.services.heygen.client import ServiceType

import os
from src.config import config
from src.knowledge.lang import LANG_PROFILES
from .langgraph_processor import LanggraphProcessor
from src.rag.graph import create_workflow_graph

# Voix Cartesia masculines verifiees (sonic-3) par langue ; surchargeables via CARTESIA_VOICE_<LANG>.
VOICE_IDS = {
    "fr": "fbc431c6-7d79-4ef5-b1bb-aab9f579c690",  # Younes - Clear Helper (masculine, fr)
    "en": "1fcd23d0-bf12-4896-8f60-4f21ef5c9b98",  # Austin - Conversational Guide (masculine, en)
    "ar": "db873303-3a70-4d9d-867a-0d70a6377195",  # Tariq - Wise Advisor (masculine, ar)
}


def _language_profile(language: str):
    return LANG_PROFILES.get(language) or LANG_PROFILES["en"]


class ServiceFactory:
    """Factory class for creating and configuring all pipeline services."""

    @staticmethod
    def create_webrtc_transport(
        webrtc_connection: SmallWebRTCConnection,
    ) -> SmallWebRTCTransport:
        """Create and return a SmallWebRTCTransport instance with VAD configuration."""
        return SmallWebRTCTransport(
            webrtc_connection=webrtc_connection,
            params=TransportParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
                video_out_enabled=bool(getattr(config, "AVATAR_VIDEO_ENABLED", True)),
                vad_analyzer=SileroVADAnalyzer(
                    params=VADParams(
                        confidence=getattr(config, "VAD_CONFIDENCE", 0.85),
                        min_volume=getattr(config, "VAD_MIN_VOLUME", 0.75),
                        start_secs=getattr(config, "VAD_START_SECS", 0.25),
                        stop_secs=getattr(config, "VAD_STOP_SECS", 0.9),
                    )
                ),
            ),
        )

    @staticmethod
    def create_stt_service(language: str = "en"):
        """Create STT service for the requested language (profile M2)."""
        profile = _language_profile(language)
        return CartesiaSTTService(
            api_key=os.getenv("CARTESIA_API_KEY") or config.CARTESIA_API_KEY,
            live_options=CartesiaLiveOptions(
                model="ink-whisper",
                language=profile.stt_language,
            ),
        )

    @staticmethod
    def create_tts_service(language: str = "en"):
        """Create TTS service and voice for the requested language (profile M2)."""
        profile = _language_profile(language)
        env_voice = (os.getenv(f"CARTESIA_VOICE_{profile.code.upper()}") or "").strip()
        voice_id = (
            env_voice
            or profile.voice_id
            or VOICE_IDS.get(profile.code)
            or VOICE_IDS["en"]
        )
        return CartesiaTTSService(
            api_key=os.getenv("CARTESIA_API_KEY") or config.CARTESIA_API_KEY,
            voice_id=voice_id,
            model="sonic-3",
            params=CartesiaTTSService.InputParams(language=profile.tts_language, speed="slow"),
        )

    @staticmethod
    def create_llm_processor(
        language: str = "en",
        participant_id: str = "default",
        image_context: dict = None,
        *,
        session=None,
        checkpointer=None,
        on_itinerary=None,
        on_voice_control=None,
    ) -> LanggraphProcessor:
        """Create LLM processor with the LangGraph agent and persistent checkpointer."""
        graph = create_workflow_graph(language=language, checkpointer=checkpointer)
        if image_context is None:
            image_context = {}
        return LanggraphProcessor(
            graph=graph,
            language=language,
            lead_id=participant_id,
            image_context=image_context,
            session=session,
            on_itinerary=on_itinerary,
            on_voice_control=on_voice_control,
            prefetch_overviews=True,
        )

    @staticmethod
    def get_output_service(transport: BaseTransport):
        """Get output service from transport."""
        return transport.output()

    @staticmethod
    def create_heygen_service(service_type: ServiceType, session):
        # Avatar video Tavus optionnel (desactive si AVATAR_VIDEO_ENABLED=false).
        if not getattr(config, "AVATAR_VIDEO_ENABLED", True):
            return None
        from pipecat.services.tavus.video import TavusVideoService  # import tardif (daily-python)

        return TavusVideoService(
            api_key=os.getenv("TAVUS_API_KEY") or config.TAVUS_API_KEY,
            replica_id="r7bc3db0d581",
            session=session,
        )

    @staticmethod
    def create_user_aggregator() -> tuple:
        """Create context and user aggregator"""
        context = OpenAILLMContext()
        aggregator = LLMUserContextAggregator(
            context,
            params=LLMUserAggregatorParams(
                # Cartesia flushes on VAD stop. Keep Pipecat's default grace period
                # for late final segments after the real speech-stop event.
                aggregation_timeout=0.5,
            ),
        )
        return context, aggregator
