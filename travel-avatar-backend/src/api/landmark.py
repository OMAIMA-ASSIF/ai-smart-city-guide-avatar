"""STUB (M5, sprint 0) : renvoie les fixtures. M1 remplace ce fichier par la vraie implementation."""

from fastapi import APIRouter, HTTPException, Request

from ._fixtures import load_fixture, require_mock

router = APIRouter(prefix="/api/landmark", tags=["landmark"])

STATUSES = ("recognized", "uncertain", "unknown")


@router.post("/identify")
async def identify(request: Request, status: str = "recognized"):
    """Ignore l'image. `?status=uncertain|unknown` choisit la fixture (utile pour tester l'interface)."""
    require_mock("landmark")
    if status not in STATUSES:
        raise HTTPException(status_code=400, detail=f"status doit etre dans {STATUSES}")
    return load_fixture(f"landmark_result.{status}")


@router.get("")
async def list_landmarks():
    require_mock("landmark")
    return {"items": []}
