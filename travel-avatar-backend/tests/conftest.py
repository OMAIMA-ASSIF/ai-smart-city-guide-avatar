"""Configuration commune des tests backend (M5).

Les tests ne doivent jamais appeler de service externe :
- cles factices dans l'environnement avant le premier import de src.config ;
- base SQLite temporaire (jamais data/app.db) ;
- client de test FastAPI ;
- faux fournisseurs STT, TTS, LLM et Tavus.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

# Cles factices : certains modules lisent l'environnement a l'import.
for _key in (
    "GROQ_API_KEY",
    "GOOGLE_MAPS_API_KEY",
    "TAVUS_API_KEY",
    "SERPER_API_KEY",
    "CARTESIA_API_KEY",
):
    os.environ.setdefault(_key, "test-key")

os.environ.setdefault("JWT_SECRET", "test-secret-0123456789abcdef0123456789abcdef")

# Base SQLite temporaire, definie avant le premier import de src.config/src.db.
_TEST_DIR = Path(tempfile.mkdtemp(prefix="travel-avatar-tests-"))
_TEST_DB = _TEST_DIR / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB.as_posix()}"

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


class FakeSTT:
    """Faux service de transcription : renvoie toujours un texte fixe."""

    def __init__(self, text: str = "Bonjour, je suis votre assistant.") -> None:
        self.text = text
        self.calls: list[dict[str, Any]] = []

    async def transcribe(self, audio: Any = None, **kwargs: Any) -> str:
        self.calls.append({"audio": audio, **kwargs})
        return self.text


class FakeTTS:
    """Faux service de synthese vocale : renvoie un audio factice."""

    def __init__(self, audio: bytes = b"fake-audio") -> None:
        self.audio = audio
        self.calls: list[dict[str, Any]] = []

    async def synthesize(self, text: str, **kwargs: Any) -> bytes:
        self.calls.append({"text": text, **kwargs})
        return self.audio


class FakeLLM:
    """Faux LLM : reponse deterministe, sans appel reseau."""

    def __init__(self, reply: str = "Reponse de test") -> None:
        self.reply = reply
        self.calls: list[Any] = []

    async def ainvoke(self, messages: Any, **kwargs: Any) -> str:
        self.calls.append(messages)
        return self.reply

    def invoke(self, messages: Any, **kwargs: Any) -> str:
        self.calls.append(messages)
        return self.reply


class FakeTavus:
    """Faux avatar video Tavus : cree une session factice."""

    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    async def create_session(self, *args: Any, **kwargs: Any) -> dict[str, str]:
        self.calls.append({"args": args, **kwargs})
        return {
            "session_id": "fake-tavus-session",
            "conversation_url": "http://localhost/fake-tavus",
        }


@pytest.fixture
def app() -> FastAPI:
    from src.api import ROUTERS
    from src.db.session import init_db

    init_db()
    application = FastAPI()
    for router in ROUTERS:
        application.include_router(router)
    return application


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)


@pytest.fixture
def fake_stt() -> FakeSTT:
    return FakeSTT()


@pytest.fixture
def fake_tts() -> FakeTTS:
    return FakeTTS()


@pytest.fixture
def fake_llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def fake_tavus() -> FakeTavus:
    return FakeTavus()


@pytest.fixture
def fake_providers(
    monkeypatch: pytest.MonkeyPatch,
    fake_stt: FakeSTT,
    fake_tts: FakeTTS,
    fake_llm: FakeLLM,
    fake_tavus: FakeTavus,
) -> dict[str, Any]:
    """Remplace les fournisseurs de ServiceFactory par les faux services."""
    from src.pipeline.service_factory import ServiceFactory

    monkeypatch.setattr(
        ServiceFactory, "create_stt_service", staticmethod(lambda *a, **k: fake_stt)
    )
    monkeypatch.setattr(
        ServiceFactory, "create_tts_service", staticmethod(lambda *a, **k: fake_tts)
    )
    monkeypatch.setattr(
        ServiceFactory, "create_llm_processor", staticmethod(lambda *a, **k: fake_llm)
    )
    monkeypatch.setattr(
        ServiceFactory, "create_heygen_service", staticmethod(lambda *a, **k: fake_tavus)
    )
    return {"stt": fake_stt, "tts": fake_tts, "llm": fake_llm, "tavus": fake_tavus}


def pytest_sessionfinish(session, exitstatus) -> None:
    """Nettoie la base SQLite temporaire en fin de session."""
    try:
        from src.db.session import engine

        engine.dispose()
    except Exception:
        pass
    shutil.rmtree(_TEST_DIR, ignore_errors=True)
