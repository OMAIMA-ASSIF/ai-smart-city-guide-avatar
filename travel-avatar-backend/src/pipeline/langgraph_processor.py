import os
import re
from typing import Any, Dict, Optional
import json

from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.messages import HumanMessage, AIMessageChunk
from langgraph.graph import StateGraph
from loguru import logger
from pipecat.frames.frames import (
    Frame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    TextFrame,
    OutputTransportMessageFrame,
)
from pipecat.processors.aggregators.openai_llm_context import OpenAILLMContextFrame

from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

# Optional langfuse import
try:
    from langfuse.langchain import CallbackHandler as LangfuseCallbackHandler  # type: ignore
except ImportError:
    LangfuseCallbackHandler = None

ERROR_MESSAGES = {
    "en": "Sorry, I encountered an error. Could you please rephrase your question?",
    "fr": "Désolé, j'ai rencontré une erreur. Pourriez-vous reformuler votre question?",
}

class LanggraphProcessor(FrameProcessor):
    """
    A frame processor that integrates LangGraph with Pipecat for voice assistant functionality.
    """

    def __init__(
        self,
        graph: StateGraph,
        *,
        language: str = "en",
        lead_id: Optional[str] = None,
        image_context: dict = None,
        **kwargs,
    ):
        super().__init__(**kwargs)
        self._graph = graph
        self._participant_id: Optional[str] = lead_id
        self._language = language
        if image_context is None:
            self._image_context = {}
        else:
            self._image_context = image_context
        self._callbacks: list[BaseCallbackHandler] = self._setup_callbacks()

    def _setup_callbacks(self) -> list[BaseCallbackHandler]:
        """Setup callbacks including optional Langfuse integration."""
        callbacks = []
        if os.getenv("LANGFUSE_HOST") and LangfuseCallbackHandler:
            callbacks.append(LangfuseCallbackHandler())
        return callbacks

    def can_generate_metrics(self) -> bool:
        """Check if this processor can generate metrics."""
        return True

    def _clean_content(self, content: str) -> str:
        """Clean and post-process content before sending as TextFrame."""
        if not isinstance(content, str):
            content = str(content)

        # Remove special characters and markdown formatting
        clean_content = re.sub(
            r'["&\$*#`_~>\+\^\[\]\{\}\|\\/]',
            "",
            content,
        )
        return clean_content

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        """Process incoming frames and route to appropriate handlers."""
        await super().process_frame(frame, direction)
        try:
            if isinstance(frame, OpenAILLMContextFrame):
                logger.debug(f"Processing LLM messages frame: {frame}")
                text = frame.context.messages[-1]["content"]
                logger.debug(f"Langgraph processing: {text}")
                await self._process_text_input(text.strip())
            else:
                await self.push_frame(frame, direction)
        except Exception as e:
            logger.error(f"Error processing frame: {e}")
            await self._send_error_message()

    async def _process_text_input(self, text: str) -> None:
        """Process text input through the graph."""
        if not text.strip():
            return

        logger.info(f"Processing text: '{text}'")

        # CHECK FOR IMAGE CONTEXT
        img_ctx = self._image_context.get(self._participant_id)
        if img_ctx:
            logger.info("🖼️ IMAGE CONTEXT FOUND!")
            logger.info(f"   Monument: {img_ctx['monument_name']}")
        else:
            logger.info("📭 No image context")

        await self.push_frame(LLMFullResponseStartFrame())
        await self.start_ttfb_metrics()
        await self.start_processing_metrics()

        try:
            await self._handle_conversation(text, img_ctx)
        except Exception as e:
            logger.exception(f"Error in text processing: {e}")
            await self._send_error_message()
        finally:
            await self.stop_processing_metrics()
            await self.push_frame(LLMFullResponseEndFrame())
            # Signal completion
            await self.push_frame(
                OutputTransportMessageFrame(message={"type": "llm_complete"})
            )

    async def _handle_conversation(
        self, query: str, image_ctx: Optional[Dict] = None
    ) -> None:
        """Handle conversation with the agent."""
        config = {
            "configurable": {"thread_id": self._participant_id},
            "callbacks": self._callbacks,
        }

        message_content = query
        if image_ctx:
            message_content = f"""Image of: {image_ctx["monument_name"]}

User question: {query}"""
            logger.info("💬 Enhanced with image context")

        # Prepare state update
        state_update = {"messages": [HumanMessage(content=message_content)]}

        # Remove it after use
        removed = self._image_context.pop(self._participant_id, None)
        if removed:
            logger.info("🗑️ Image context removed")
        # Stream response
        await self._stream_response(state_update, config)

    async def _stream_response(
        self, state_update: Dict[str, Any], config: Dict[str, Any]
    ) -> None:
        """Stream agent response chunk by chunk using messages mode."""
        ttfb_stopped = False

        try:
            stream = self._graph.astream(state_update, config, stream_mode="messages")

            async for chunk, metadata in stream:
                # Check if this is the geocode_locations node
                if metadata.get("langgraph_node") == "tools":
                    try:
                        result = json.loads(chunk.content)

                        # Normalize to list (single object or list)
                        locations = result if isinstance(result, list) else [result]
                        # Validate each location
                        expected_keys = {"lat", "lng", "name", "desc"}
                        valid_locations = [
                            loc
                            for loc in locations
                            if isinstance(loc, dict)
                            and expected_keys.issubset(loc.keys())
                        ]

                        if valid_locations:
                            await self.push_frame(
                                OutputTransportMessageFrame(
                                    message={
                                        "type": "geocode_data",
                                        "locations": valid_locations,
                                    }
                                )
                            )
                            logger.success("🗺️ Sent GEOCODE Locations")

                    except (json.JSONDecodeError, AttributeError) as e:
                        logger.error(f"❌ Failed to parse geocode: {e}")

                # Process AI message chunks
                if isinstance(chunk, AIMessageChunk) and chunk.content:
                    if not ttfb_stopped:
                        await self.stop_ttfb_metrics()
                        ttfb_stopped = True

                    clean_content = self._clean_content(chunk.content)
                    if clean_content:
                        # Send to TTS
                        await self.push_frame(TextFrame(clean_content))
                        # Send to client in parallel
                        await self.push_frame(
                            OutputTransportMessageFrame(
                                message={
                                    "type": "llm_chunk",
                                    "text": clean_content,
                                }
                            )
                        )

        except Exception as e:
            logger.error(f"Error in streaming: {e}")
            raise

    async def _send_error_message(self) -> None:
        """Send an error message in the user's language."""
        try:
            error_msg = ERROR_MESSAGES.get(self._language, ERROR_MESSAGES["en"])
            await self.push_frame(TextFrame(error_msg))
        except Exception as e:
            logger.error(f"Failed to send error message: {e}")
