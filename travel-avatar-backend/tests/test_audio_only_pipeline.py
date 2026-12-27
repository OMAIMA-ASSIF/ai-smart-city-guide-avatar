"""Tests for optional Tavus video (AVATAR_VIDEO_ENABLED) in audio-only WebRTC mode."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from src.config import Config
from src.pipeline.runner import BotRunner
from src.pipeline.service_factory import ServiceFactory
from src.pipeline.session_context import SessionContext


def _set_required_non_tavus(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GROQ_API_KEY", "test-groq")
    monkeypatch.setenv("SERPER_API_KEY", "test-serper")
    monkeypatch.setenv("CARTESIA_API_KEY", "test-cartesia")
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-gmaps")


def test_config_requires_tavus_by_default(monkeypatch: pytest.MonkeyPatch):
    _set_required_non_tavus(monkeypatch)
    monkeypatch.delenv("AVATAR_VIDEO_ENABLED", raising=False)
    monkeypatch.delenv("TAVUS_API_KEY", raising=False)
    with pytest.raises(ValueError, match="TAVUS_API_KEY"):
        Config()


def test_config_allows_missing_tavus_key_when_video_disabled(monkeypatch: pytest.MonkeyPatch):
    _set_required_non_tavus(monkeypatch)
    monkeypatch.setenv("AVATAR_VIDEO_ENABLED", "false")
    monkeypatch.delenv("TAVUS_API_KEY", raising=False)
    cfg = Config()
    assert cfg.AVATAR_VIDEO_ENABLED is False
    assert cfg.TAVUS_API_KEY == ""


def test_service_factory_skips_tavus_when_disabled(monkeypatch: pytest.MonkeyPatch):
    from src.pipeline import service_factory

    monkeypatch.setattr(service_factory.config, "AVATAR_VIDEO_ENABLED", False, raising=False)
    result = ServiceFactory.create_heygen_service(service_type=MagicMock(), session=MagicMock())
    assert result is None


def test_runner_builds_audio_only_pipeline_without_none_service(monkeypatch: pytest.MonkeyPatch):
    runner = BotRunner(connection_manager=MagicMock())
    transport = MagicMock()
    transport.input.return_value = "IN"
    transport.output.return_value = "OUT"
    session = SessionContext(session_id="s-audio-only", language="fr")
    narrator = MagicMock()

    monkeypatch.setattr(ServiceFactory, "create_user_aggregator", lambda: ("CTX", "AGG"))
    monkeypatch.setattr(ServiceFactory, "create_stt_service", lambda _lang: "STT")
    monkeypatch.setattr(ServiceFactory, "create_llm_processor", lambda **_kw: "LLM")

    services = runner._create_pipeline_services(
        transport=transport,
        session=session,
        tts_service="TTS",
        heygen_service=None,
        narrator=narrator,
    )
    assert None not in services
    assert "IN" in services
    assert "STT" in services
    assert "LLM" in services
    assert "TTS" in services
    assert services[-1] == "OUT"
