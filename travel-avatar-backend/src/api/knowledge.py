"""STUB (M5, sprint 0) : renvoie les fixtures. M2 remplace ce fichier par la vraie implementation."""

from typing import Optional

from fastapi import APIRouter

from ._fixtures import load_fixture, require_mock

router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])


@router.get("/search")
async def search(q: str = "", lang: str = "fr", landmark_id: Optional[str] = None):
    require_mock("knowledge")
    return load_fixture("sources.sample")


@router.get("/sources")
async def sources():
    require_mock("knowledge")
    return {"items": load_fixture("sources.sample")["items"]}
