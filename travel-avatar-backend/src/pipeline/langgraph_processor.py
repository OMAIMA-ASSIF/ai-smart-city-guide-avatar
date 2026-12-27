"""Pont entre Pipecat et l'agent LangGraph (M5 / integration)."""

from __future__ import annotations

import os
from types import SimpleNamespace
from typing import Any, Awaitable, Callable, Optional
from uuid import uuid4

from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langgraph.graph import StateGraph
from loguru import logger
from pipecat.frames.frames import (
    Frame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    OutputTransportMessageFrame,
    TextFrame,
)
from pipecat.processors.aggregators.openai_llm_context import OpenAILLMContextFrame
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

from src.knowledge.destination import active_destinations, destinations_in, is_city_overview
from src.observability.agent_timing import AgentTiming
from src.pipeline import tool_events
from src.pipeline.itinerary_narrator import voice_control
from src.pipeline.messages import LandmarkResult, MessageType
from src.pipeline.spoken_messages import get_message
from src.pipeline.text_cleaner import clean_for_tts
from src.rag.prompts import format_landmark_hint
from src.rag.tools_knowledge import NO_RESULT, search_knowledge

# Optional langfuse import
try:
    from langfuse.langchain import CallbackHandler as LangfuseCallbackHandler  # type: ignore
except ImportError:
    LangfuseCallbackHandler = None

ItineraryCallback = Callable[[dict[str, Any]], Awaitable[None]]
ControlCallback = Callable[[str, Optional[int]], Awaitable[bool]]


def _content_text(content: Any) -> str:
    """Texte d'un AIMessageChunk (chaine ou liste de blocs de contenu)."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text", "")))
        return "".join(parts)
    return "" if content is None else str(content)


class LanggraphProcessor(FrameProcessor):
    """A frame processor that integrates LangGraph with Pipecat."""

    def __init__(
        self,
        graph: StateGraph,
        *,
        language: str = "en",
        lead_id: Optional[str] = None,
        image_context: dict | None = None,
        session=None,
        on_itinerary: Optional[ItineraryCallback] = None,
        on_voice_control: Optional[ControlCallback] = None,
        prefetch_overviews: bool = False,
        **kwargs,
    ):
        super().__init__(**kwargs)
        self._graph = graph
        self._session = session
        self._destination_ids: tuple[str, ...] = ()
        self._participant_id: str = lead_id or getattr(session, "session_id", None) or "default"
        self._language = language
        self._image_context = {} if image_context is None else image_context
        self._on_itinerary = on_itinerary
        self._on_voice_control = on_voice_control
        self._prefetch_overviews = prefetch_overviews
        self._callbacks: list[BaseCallbackHandler] = self._setup_callbacks()

    def _setup_callbacks(self) -> list[BaseCallbackHandler]:
        """Setup callbacks including optional Langfuse integration."""
        callbacks = []
        if os.getenv("LANGFUSE_HOST") and LangfuseCallbackHandler:
            callbacks.append(LangfuseCallbackHandler())
        return callbacks

    def can_generate_metrics(self) -> bool:
        return True

    def _current_language(self) -> str:
        return getattr(self._session, "language", None) or self._language

    def _hint_text(self) -> str:
        """Ligne d'indice de reconnaissance ajoutee a la question (M2 : hints.py)."""
        if self._session is None or not getattr(self._session, "landmark", None):
            return ""
        raw = self._session.landmark
        try:
            contract = raw if isinstance(raw, LandmarkResult) else LandmarkResult.model_validate(raw)
            lang = getattr(self._session, "language", self._language) or self._language
            return format_landmark_hint(SimpleNamespace(landmark=contract), lang)
        except Exception as exc:
            logger.debug(f"Indice de reconnaissance indisponible : {exc}")
            try:
                return self._session.landmark_hint() or ""
            except Exception:
                return ""

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        """Process incoming frames and route to appropriate handlers."""
        await super().process_frame(frame, direction)
        try:
            if isinstance(frame, OpenAILLMContextFrame):
                logger.debug(f"Processing LLM messages frame: {frame}")
                text = _content_text(frame.context.messages[-1].get("content", ""))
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

        if self._on_voice_control:
            command = voice_control(text)
            if command:
                action, index = command
                try:
                    if await self._on_voice_control(action, index):
                        logger.info(f"Voice control handled: {action} {index}")
                        return
                except Exception as exc:
                    logger.warning(f"Voice control failed: {exc}")

        await self.push_frame(LLMFullResponseStartFrame())
        await self.start_ttfb_metrics()
        await self.start_processing_metrics()
        pending_itinerary = None
        try:
            pending_itinerary = await self._handle_conversation(text)
        except Exception as e:
            logger.exception(f"Error in text processing: {e}")
            await self._send_error_message()
        finally:
            await self.stop_processing_metrics()
            await self.push_frame(LLMFullResponseEndFrame())
            await self.push_frame(OutputTransportMessageFrame(message={"type": MessageType.LLM_COMPLETE}))
            if pending_itinerary and self._on_itinerary:
                try:
                    await self._on_itinerary(pending_itinerary)
                except Exception as exc:
                    logger.warning(f"Itinerary narration start failed: {exc}")

    async def _handle_conversation(self, query: str) -> Optional[dict[str, Any]]:
        """Handle conversation with the agent."""
        thread_id = getattr(self._session, "session_id", None) or self._participant_id
        timing = AgentTiming(thread_id)
        config = {
            "configurable": {"thread_id": thread_id},
            "callbacks": [*self._callbacks, timing],
        }

        message_content = query
        explicit = destinations_in(query)
        if explicit:
            self._destination_ids = explicit
            if self._session is not None:
                self._session.destination_ids = explicit
        destinations = getattr(self._session, "destination_ids", self._destination_ids)
        hint = self._hint_text()
        if destinations and hint:
            landmark = self._session.landmark
            place = landmark.get("landmark") if isinstance(landmark, dict) else getattr(landmark, "landmark", None)
            city = place.get("city") if isinstance(place, dict) else getattr(place, "city", None)
            if (city or explicit) and not set(destinations_in(city or "")).intersection(destinations):
                hint = ""
        if hint:
            message_content = f"{query}\n\n{hint}"
        elif self._session is None:
            img_ctx = self._image_context.pop(self._participant_id, None)
            if img_ctx:
                name = img_ctx.get("monument_name") if isinstance(img_ctx, dict) else None
                if name:
                    message_content = f"Image of: {name}\n\nUser question: {query}"

        if destinations:
            message_content += (
                f"\n\n[Current destination: {', '.join(destinations)}. "
                "Use the current destination for follow-ups and search for the specific topic asked. "
                "Use only evidence about this destination for factual claims about it. "
                "If relevant evidence is unavailable, say so explicitly.]"
            )
        state_update = {"messages": [HumanMessage(content=message_content)]}
        token = active_destinations.set(destinations)
        status = "incomplete"
        try:
            if self._prefetch_overviews and is_city_overview(query):
                await self._prefetch_overview(query, state_update, config)
            result = await self._stream_response(state_update, config)
            status = "complete"
            return result
        finally:
            active_destinations.reset(token)
            timing.finish_turn(status)

    async def _prefetch_overview(self, query, state_update, config) -> None:
        """Run the mandatory corpus lookup directly for an unambiguous city overview."""
        call = {"name": search_knowledge.name, "args": {"query": query}, "id": uuid4().hex}
        try:
            result = await search_knowledge.ainvoke({**call, "type": "tool_call"}, config=config)
        except Exception:
            logger.warning("City overview lookup failed, proceeding with the agent")
            return
        state_update["messages"].extend([AIMessage(content="", tool_calls=[call]), result])
        if result.content != NO_RESULT:
            state_update["messages"][0].content += (
                "\nUse the corpus lookup already supplied for this overview. "
                "Only call another tool if the passages cannot answer the requested overview."
            )

    async def _stream_response(
        self, state_update: dict[str, Any], config: dict[str, Any]
    ) -> Optional[dict[str, Any]]:
        """Stream agent response and tool events to client / TTS."""
        ttfb_stopped = False
        pending_itinerary = None
        source_items = {}
        sent_text = False

        def collect_sources(result: ToolMessage) -> None:
            for item in (result.artifact or {}).get("items", []):
                source_items[(item["source_url"], item["snippet"])] = item

        for result in state_update["messages"]:
            if isinstance(result, ToolMessage) and result.name == search_knowledge.name:
                collect_sources(result)
        try:
            stream = self._graph.astream(state_update, config, stream_mode="messages")
            async for chunk, metadata in stream:
                if isinstance(chunk, ToolMessage) and chunk.name:
                    if chunk.name == search_knowledge.name:
                        collect_sources(chunk)
                        continue
                    payload = chunk.artifact if chunk.artifact is not None else chunk.content
                    for message in tool_events.dispatch(chunk.name, payload):
                        await self.push_frame(OutputTransportMessageFrame(message=message))
                        if message.get("type") == MessageType.ITINERARY_DATA:
                            pending_itinerary = message
                    continue

                if isinstance(chunk, AIMessageChunk):
                    content = _content_text(chunk.content)
                    if not content:
                        continue
                    if not ttfb_stopped:
                        await self.stop_ttfb_metrics()
                        ttfb_stopped = True
                    clean_content = clean_for_tts(content, self._current_language())
                    if clean_content:
                        sent_text = sent_text or bool(clean_content.strip())
                        await self.push_frame(TextFrame(clean_content))
                        await self.push_frame(
                            OutputTransportMessageFrame(
                                message={"type": MessageType.LLM_CHUNK, "text": clean_content}
                            )
                        )
            if sent_text and source_items:
                items = [
                    {**item, "n": n} for n, item in enumerate(source_items.values(), 1)
                ]
                for message in tool_events.dispatch(search_knowledge.name, {"items": items}):
                    await self.push_frame(OutputTransportMessageFrame(message=message))
        except Exception as e:
            logger.error(f"Error in streaming: {e}")
            raise
        return pending_itinerary

    async def _send_error_message(self) -> None:
        """Send an error message in the user's language."""
        try:
            error_msg = get_message(self._current_language(), "error")
            await self.push_frame(TextFrame(error_msg))
        except Exception as e:
            logger.error(f"Failed to send error message: {e}")
