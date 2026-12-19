"""Configuration commune des tests (M5). Les tests ne doivent jamais appeler un service externe."""

import os

# Cles factices : certains modules lisent l'environnement a l'import.
for _key in (
    "GROQ_API_KEY",
    "GOOGLE_MAPS_API_KEY",
    "TAVUS_API_KEY",
    "SERPER_API_KEY",
    "CARTESIA_API_KEY",
    "HEYGEN_LIVE_AVATAR_API_KEY",
    "TAVILY_API_KEY",
):
    os.environ.setdefault(_key, "test-key")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


@pytest.fixture
def app() -> FastAPI:
    from src.api import ROUTERS

    application = FastAPI()
    for router in ROUTERS:
        application.include_router(router)
    return application


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)
