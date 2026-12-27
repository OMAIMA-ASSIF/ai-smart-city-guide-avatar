"""Endpoints du corpus (M2) : recherche de passages sources et bibliographie.

En mode demo, seules les requetes correspondant au titre d'une fixture la retournent.
"""

import csv
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Query, Request
from starlette.concurrency import run_in_threadpool

from src.knowledge.destination import destinations_in

from ._fixtures import load_fixture, mocked_modules
from .deps import get_retriever

router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])

SOURCES_CSV = Path(__file__).resolve().parents[2] / "data" / "corpus" / "sources.csv"


@router.get("/search")
async def search(
    request: Request,
    q: str = Query(..., min_length=2),
    lang: str = "fr",
    landmark_id: Optional[str] = None,
    k: int = Query(4, ge=1, le=10),
):
    if "knowledge" in mocked_modules():
        fixture = load_fixture("sources.sample")
        items = [item for item in fixture["items"] if item["title"].casefold() == q.strip().casefold()]
        return {**fixture, "items": items} if items else {"items": []}
    retriever = get_retriever(request)
    destinations = destinations_in(q)
    filters = {"landmark_id": landmark_id, "k": k}
    if destinations:
        filters["city_id"] = destinations[0] if len(destinations) == 1 else destinations
    passages = await run_in_threadpool(retriever.search, q, lang, **filters)
    return {
        "items": [
            {
                "n": i + 1,
                "title": p.title,
                "source_url": p.source_url,
                "license": p.license,
                "lang": p.lang,
                "snippet": p.text[:300],
            }
            for i, p in enumerate(passages)
        ]
    }


@router.get("/sources")
async def sources():
    if "knowledge" in mocked_modules():
        return {"items": load_fixture("sources.sample")["items"]}
    with SOURCES_CSV.open(encoding="utf-8") as f:
        return {"items": list(csv.DictReader(f))}
