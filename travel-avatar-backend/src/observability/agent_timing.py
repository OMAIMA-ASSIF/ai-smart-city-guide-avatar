"""Provider and tool timings for a single conversation turn."""

from time import perf_counter

from langchain_core.callbacks import AsyncCallbackHandler
from loguru import logger


class AgentTiming(AsyncCallbackHandler):
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.turn_started = perf_counter()
        self._models = {}
        self._tools = {}

    async def on_chat_model_start(self, serialized, messages, *, run_id, **kwargs):
        self._models[run_id] = (perf_counter(), None)

    async def on_llm_new_token(self, token, *, run_id, **kwargs):
        if run_id in self._models:
            started, first = self._models[run_id]
            if first is None:
                chunk = kwargs.get("chunk")
                message = getattr(chunk, "message", None)
                if token or getattr(message, "tool_call_chunks", None) or getattr(
                    message, "additional_kwargs", None
                ):
                    self._models[run_id] = (started, perf_counter())

    async def on_llm_end(self, response, *, run_id, **kwargs):
        self._finish_model(run_id, "complete")

    async def on_llm_error(self, error, *, run_id, **kwargs):
        self._finish_model(run_id, "error")

    def _finish_model(self, run_id, status):
        model = self._models.pop(run_id, None)
        if model:
            started, first = model
            self._log("llm", started, status, ttft_ms=self._ms(first - started) if first else None)

    async def on_tool_start(self, serialized, input_str, *, run_id, **kwargs):
        self._tools[run_id] = (perf_counter(), (serialized or {}).get("name"))

    async def on_tool_end(self, output, *, run_id, **kwargs):
        self._finish_tool(run_id, "complete")

    async def on_tool_error(self, error, *, run_id, **kwargs):
        self._finish_tool(run_id, "error")

    def _finish_tool(self, run_id, status):
        tool = self._tools.pop(run_id, None)
        if tool:
            started, name = tool
            self._log("tool", started, status, tool=name)

    def finish_turn(self, status):
        self._log("graph", self.turn_started, status)

    @staticmethod
    def _ms(seconds):
        return round(seconds * 1000, 2)

    def _log(self, stage, started, status, **details):
        record = {
            "session_id": self.session_id,
            "turn_started": self.turn_started,
            "stage": stage,
            "offset_ms": self._ms(started - self.turn_started),
            "duration_ms": self._ms(perf_counter() - started),
            "status": status,
            **details,
        }
        logger.bind(voice_latency=record).info("voice_latency {}", record)
