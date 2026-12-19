from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..db import repositories as repo
from ..db.models import User
from .deps import get_current_user, get_db
from .schemas import ItineraryCreate, ItineraryOut

router = APIRouter(prefix="/itineraries", tags=["Itineraries"])


@router.get("", response_model=list[ItineraryOut])
def list_my_itineraries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    return repo.list_itineraries(db, current_user.id)


@router.post("", response_model=ItineraryOut, status_code=status.HTTP_201_CREATED)
def save_itinerary(
    payload: ItineraryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    return repo.create_itinerary(
        db,
        user_id=current_user.id,
        title=payload.title,
        preferences=payload.preferences,
        itinerary=payload.itinerary,
    )


@router.delete("/{itinerary_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_itinerary(
    itinerary_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    deleted = repo.delete_itinerary(db, current_user.id, itinerary_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Itineraire introuvable")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
