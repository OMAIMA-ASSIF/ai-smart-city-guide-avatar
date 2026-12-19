from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import repositories as repo
from ..db.models import User
from .deps import get_current_user, get_db
from .schemas import MeResponse, UpdateMeRequest

router = APIRouter(tags=["Users"])


def _me_response(db: Session, user: User) -> MeResponse:
    stats = repo.get_user_stats(db, user.id)
    return MeResponse(user=user, stats=stats)


@router.get("/me", response_model=MeResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MeResponse:
    return _me_response(db, current_user)


@router.patch("/me", response_model=MeResponse)
def update_me(
    payload: UpdateMeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MeResponse:
    user = repo.update_user(
        db,
        current_user,
        name=payload.name,
        language=payload.language,
    )
    return _me_response(db, user)
