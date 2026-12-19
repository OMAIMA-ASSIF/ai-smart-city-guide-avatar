"""Service factory for creating and configuring all pipeline services."""

from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.services.groq.stt import GroqSTTService
from pipecat.services.groq.tts import GroqTTSService
from pipecat.transcriptions.language import Language
from pipecat.services.heygen.video import HeyGenVideoService
from pipecat.services.heygen.client import ServiceType
from pipecat.services.heygen.api_interactive_avatar import NewSessionRequest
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
from pipecat.services.simli.video import SimliVideoService
from pipecat.services.tavus.video import TavusVideoService

import os
from src.config import config
from .langgraph_processor import LanggraphProcessor
from src.rag.graph import create_workflow_graph
# from pipecat.processors.frameworks.langchain import LangchainProcessor


class ServiceFactory:
    """Factory class for creating and configuring all pipeline services."""

    @staticmethod
    def create_webrtc_transport(
        webrtc_connection: SmallWebRTCConnection,
    ) -> SmallWebRTCTransport:
        """
        Create and return a SmallWebRTCTransport instance with VAD configuration.

        Args:
            webrtc_connection: WebRTC connection instance

        Returns:
            Configured SmallWebRTCTransport instance
        """
        return SmallWebRTCTransport(
            webrtc_connection=webrtc_connection,
            params=TransportParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
                video_out_enabled=True,
                vad_analyzer=SileroVADAnalyzer(
                    params=VADParams(
                        confidence=0.85,
                        min_volume=0.75,
                        start_secs=0.25,
                        stop_secs=0.9,
                    )
                ),
            ),
        )

    @staticmethod
    def create_stt_service(language: str = "en") -> GroqSTTService:
        """
        Create STT service for English.

        Args:
            language: Language code (only 'en' supported)

        Returns:
            Configured GroqSTTService instance
        """
        # return GroqSTTService(
        #     api_key=config.GROQ_API_KEY,
        #     language=Language.EN,
        # )

        return CartesiaSTTService(
            api_key=os.getenv("CARTESIA_API_KEY"),
            live_options=CartesiaLiveOptions(
                model="ink-whisper",
                language=language,
            ),
        )

    @staticmethod
    def create_tts_service(language: str = "en") -> GroqTTSService:
        """
        Create TTS service for English.

        Args:
            language: Language code (only 'en' supported)

        Returns:
            Configured GroqTTSService instance
        """
        # return GroqTTSService(
        #     api_key=config.GROQ_API_KEY,
        #     voice_id="Celeste-PlayAI",
        #     model_name="playai-tts",
        #     params=GroqTTSService.InputParams(
        #         language=Language.EN,
        #         speed=1.0,
        #     ),
        # )
        voice_ids = {
            "en": "e07c00bc-4134-4eae-9ea4-1a55fb45746b",  # Your current English voice
            "fr": "a8a1eb38-5f15-4c1d-8722-7ac0f329727d",  # Get from Cartesia dashboard
        }
        return CartesiaTTSService(
            api_key=os.getenv("CARTESIA_API_KEY"),
            voice_id=voice_ids.get(language, voice_ids["en"]),
            model="sonic-3",
            params=CartesiaTTSService.InputParams(language=language, speed="slow"),
        )

    @staticmethod
    def create_llm_processor(
        language: str = "en",
        participant_id: str = "default",
        image_context: dict = None,
    ) -> LanggraphProcessor:
        """
        Create LLM processor with LangGraph agent.

        Args:
            session_id: Optional session ID
            language: Language code (only 'en' supported)
            participant_id: Participant ID for tracking

        Returns:
            Configured LanggraphProcessor instance
        """
        graph = create_workflow_graph(language=language)
        if image_context is None:
            image_context = {}
        return LanggraphProcessor(
            graph=graph,
            language=language,
            lead_id=participant_id,
            image_context=image_context,
        )

    @staticmethod
    def get_output_service(transport: BaseTransport):
        """
        Get output service from transport.

        Args:
            transport: Base transport instance

        Returns:
            Transport output service
        """
        return transport.output()

    @staticmethod
    def create_heygen_service(service_type: ServiceType, session) -> HeyGenVideoService:
        # return HeyGenVideoService(
        #     api_key=config.HEYGEN_LIVE_AVATAR_API_KEY,
        #     session=session,
        #     service_type=service_type,
        #     session_request=NewSessionRequest(
        #         avatar_id="Katya_Chair_Sitting_public", quality="high"
        #     ),
        # )
    
        return TavusVideoService(
            api_key=os.getenv("TAVUS_API_KEY"),
            replica_id="r7bc3db0d581",
            session=session,
        )

        # return SimliVideoService(
        #     api_key=os.getenv("SIMLI_API_KEY"),
        #     face_id="cace3ef7-a4c4-425d-a8cf-a5358eb0c427",
        # )

    @staticmethod
    def create_user_aggregator() -> tuple:
        """Create context and user aggregator"""
        context = OpenAILLMContext()
        aggregator = LLMUserContextAggregator(
            context,
            params=LLMUserAggregatorParams(
                aggregation_timeout=2.0,  # Buffer for 2s after last transcription
            ),
        )
        return context, aggregator
