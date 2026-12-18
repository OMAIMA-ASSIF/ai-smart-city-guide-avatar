from loguru import logger
import aiohttp
import base64
from pipecat.frames.frames import TTSSpeakFrame
from pipecat.observers.loggers.user_bot_latency_log_observer import (
    UserBotLatencyLogObserver,
)
from pipecat.transports.base_transport import BaseTransport
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineTask, PipelineParams
from pipecat.services.heygen.client import ServiceType

from .connection_manager import ConnectionManager
from .service_factory import ServiceFactory
from src.rag.monument_classifier import MonumentClassifier
from .stt_forwared import STTForwarder

WELCOME_MESSAGES = {
    "en": "Hello! I'm your Morocco travel assistant. How can I help you plan your trip to Morocco today?",
    "fr": "Bonjour! Je suis votre assistant de voyage au Maroc. Comment puis-je vous aider à planifier votre voyage au Maroc aujourd'hui?",
}


class BotRunner:
    """Handles bot pipeline creation and execution for any transport type."""

    def __init__(
        self, connection_manager: ConnectionManager, classifier: MonumentClassifier
    ):
        self.connection_manager = connection_manager
        self.image_chunks = {}
        self.image_context = {}
        self.classifier = (
            classifier  # Use injected instance instead of creating new one
        )

    async def _identify_monument(self, image_base64: str) -> dict:
        """Identify monument from base64 image"""

        # Strip data URL prefix if present (e.g., "data:image/png;base64,")
        if "," in image_base64 and image_base64.startswith("data:"):
            image_base64 = image_base64.split(",", 1)[1]

        # Decode base64 to bytes
        image_bytes = base64.b64decode(image_base64)
        logger.debug(f"Decoded image size: {len(image_bytes)} bytes")

        # Get top match
        matches = self.classifier.classify_from_bytes(image_bytes, k=1)
        monument_name, score = matches[0]
        logger.info(f"Image classification, name: {monument_name}, score: {score}")
        return {"monument_name": monument_name, "confidence": score}

    def _create_pipeline_services(
        self,
        transport: BaseTransport,
        language: str,
        tts_service,
        participant_id: str,
        heygen_service,
    ) -> list:
        """Create and return pipeline services."""
        context, user_aggregator = ServiceFactory.create_user_aggregator()
        forwarder = STTForwarder()
        return [
            transport.input(),
            ServiceFactory.create_stt_service(language),
            forwarder,
            user_aggregator,
            ServiceFactory.create_llm_processor(
                language=language,
                participant_id=participant_id,
                image_context=self.image_context,
            ),
            tts_service,
            heygen_service,
            transport.output(),
        ]

    def _setup_turn_tracking(self, task: PipelineTask) -> None:
        """Setup turn tracking observers."""
        turn_observer = task.turn_tracking_observer
        if not turn_observer:
            return

        @turn_observer.event_handler("on_turn_started")
        async def on_turn_started(observer, turn_number):
            logger.info(f"🔄 Turn {turn_number} started")

        @turn_observer.event_handler("on_turn_ended")
        async def on_turn_ended(observer, turn_number, duration, was_interrupted):
            status = "interrupted" if was_interrupted else "completed"
            logger.info(f"🏁 Turn {turn_number} {status} in {duration:.2f}s")

    def _setup_connection_handlers(
        self,
        transport: BaseTransport,
        task: PipelineTask,
        send_welcome: bool,
        language: str,
        participant_id: str = "default",
    ) -> None:
        """Setup transport connection event handlers."""

        @transport.event_handler("on_client_connected")
        async def on_client_connected(_transport, _client):
            logger.info("Client connected")

            if send_welcome:
                welcome_message = WELCOME_MESSAGES.get(
                    language.strip(), WELCOME_MESSAGES["en"]
                )
                await task.queue_frames([TTSSpeakFrame(welcome_message)])
            else:
                logger.info("Waiting for user to speak first")

        @transport.event_handler("on_app_message")
        async def on_app_message(_transport, message, sender):
            logger.info(f"📨 Received message: {message.get('type')}")

            msg_type = message.get("type")

            if msg_type == "image_chunk":
                chunk_index = message.get("index")
                total_chunks = message.get("total")
                chunk_data = message.get("chunk")

                if total_chunks not in self.image_chunks:
                    self.image_chunks[total_chunks] = {}

                self.image_chunks[total_chunks][chunk_index] = chunk_data
                logger.info(f"📦 Chunk {chunk_index + 1}/{total_chunks} received")

                # All chunks received
                if len(self.image_chunks[total_chunks]) == total_chunks:
                    full_image = "".join(
                        self.image_chunks[total_chunks][i] for i in range(total_chunks)
                    )

                    logger.info(
                        f"📸 Complete image received! Size: {len(full_image)} characters"
                    )

                    try:
                        # Identify monument
                        monument_info = await self._identify_monument(full_image)

                        # Save context
                        self.image_context[participant_id] = monument_info

                        logger.info(f"✅ Stored: {monument_info['monument_name']}")

                        # IMMEDIATELY respond - VAD will handle interruptions
                        await task.queue_frames([TTSSpeakFrame("I see your image. What you want to know about it?")])
                    except Exception as e:
                        logger.error(f"Failed to identify monument: {e}")
                        await task.queue_frames(
                            [
                                TTSSpeakFrame(
                                    "I received the image, but I'm having trouble identifying it. Could you try again or ask me something else about Morocco?"
                                )
                            ]
                        )

                    # Clean up chunks
                    del self.image_chunks[total_chunks]

        @transport.event_handler("on_client_disconnected")
        async def on_client_disconnected(_transport, _client):
            logger.info("Client disconnected")
            await task.cancel()

    async def run_bot(
        self,
        *,
        transport: BaseTransport,
        language: str = "en",
        audio_in_sample_rate: int = 16000,
        audio_out_sample_rate: int = 16000,
        send_welcome: bool = True,
        participant_id: str = "default",
    ) -> None:
        """Run the Pipecat bot with the provided transport.

        Args:
            transport: Any BaseTransport (WebRTC, Daily, etc.)
            language: Language code (only 'en' supported)
            audio_in_sample_rate: Input sample rate (16000 for WebRTC)
            audio_out_sample_rate: Output sample rate
            session_id: Optional session ID
            send_welcome: Whether to send welcome message
            participant_id: Participant ID for tracking
        """
        async with aiohttp.ClientSession() as session:
            try:
                logger.info(
                    f"🎙️ Starting bot with {transport.__class__.__name__} "
                    f"({audio_in_sample_rate}Hz)"
                )

                # Get TTS service
                tts_service = ServiceFactory.create_tts_service(language)

                # Get Heygen service
                heygen_service = ServiceFactory.create_heygen_service(
                    service_type=ServiceType.INTERACTIVE_AVATAR, session=session
                )

                # Create pipeline
                services = self._create_pipeline_services(
                    transport,
                    language,
                    tts_service,
                    participant_id,
                    heygen_service,
                )
                pipeline = Pipeline(services)

                # Create task with audio settings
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
                    observers=[UserBotLatencyLogObserver()],
                )

                # Setup handlers
                self._setup_turn_tracking(task)
                self._setup_connection_handlers(
                    transport, task, send_welcome, language, participant_id
                )

                # Run pipeline
                runner = PipelineRunner()
                await runner.run(task)

            except Exception as e:
                logger.error(f"❌ Error running bot: {e}")
                raise
