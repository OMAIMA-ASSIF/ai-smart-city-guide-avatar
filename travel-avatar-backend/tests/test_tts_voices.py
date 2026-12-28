"""Tests for masculine Cartesia voice selection and env overrides."""

from __future__ import annotations

from unittest.mock import patch

import pytest

from src.pipeline import service_factory
from src.pipeline.service_factory import VOICE_IDS, ServiceFactory

OLD_FEMININE_FR_VOICE = "a8a1eb38-5f15-4c1d-8722-7ac0f329727d"


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
def test_default_voices_are_configured_and_masculine(
    monkeypatch: pytest.MonkeyPatch, lang: str
):
    monkeypatch.delenv(f"CARTESIA_VOICE_{lang.upper()}", raising=False)
    monkeypatch.setenv("CARTESIA_API_KEY", "test-cartesia")
    assert VOICE_IDS[lang] != OLD_FEMININE_FR_VOICE
    assert len(VOICE_IDS[lang]) > 10

    with patch.object(service_factory, "CartesiaTTSService") as mock_tts:
        ServiceFactory.create_tts_service(lang)
        _, kwargs = mock_tts.call_args
        assert kwargs["voice_id"] == VOICE_IDS[lang]
        assert kwargs["model"] == "sonic-3"
        assert mock_tts.InputParams.call_args.kwargs["language"] == lang


def test_unknown_language_falls_back_to_english_masculine_voice(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.delenv("CARTESIA_VOICE_EN", raising=False)
    monkeypatch.setenv("CARTESIA_API_KEY", "test-cartesia")

    with patch.object(service_factory, "CartesiaTTSService") as mock_tts:
        ServiceFactory.create_tts_service("de")
        _, kwargs = mock_tts.call_args
        assert kwargs["voice_id"] == VOICE_IDS["en"]


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
def test_env_voice_override_takes_precedence(
    monkeypatch: pytest.MonkeyPatch, lang: str
):
    custom_id = f"custom-{lang}-voice-id"
    monkeypatch.setenv(f"CARTESIA_VOICE_{lang.upper()}", custom_id)
    monkeypatch.setenv("CARTESIA_API_KEY", "test-cartesia")

    with patch.object(service_factory, "CartesiaTTSService") as mock_tts:
        ServiceFactory.create_tts_service(lang)
        _, kwargs = mock_tts.call_args
        assert kwargs["voice_id"] == custom_id
