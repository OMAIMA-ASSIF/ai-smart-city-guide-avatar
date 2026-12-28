from __future__ import annotations

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..db import repositories as repo
from ..security.jwt import create_access_token, create_refresh_token, decode_token
from ..security.passwords import hash_password, verify_password
from ..security.rate_limit import rate_limit_auth
from .deps import get_db
from .schemas import AuthResponse, LoginRequest, RefreshRequest, RegisterRequest, TokenResponse

router = APIRouter(
    prefix="/auth",
    tags=["Auth"],
    dependencies=[Depends(rate_limit_auth)],
)


def _issue_tokens(user_id: int) -> dict[str, str]:
    return {
        "access_token": create_access_token(user_id),
        "refresh_token": create_refresh_token(user_id),
        "token_type": "bearer",
    }


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    if repo.get_user_by_email(db, payload.email) is not None:
        raise HTTPException(status_code=409, detail="Cet email est deja utilise.")

    try:
        password_hash = hash_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    user = repo.create_user(
        db,
        name=payload.name,
        email=payload.email,
        password_hash=password_hash,
        language=payload.language,
    )
    return AuthResponse(user=user, **_issue_tokens(user.id))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    user = repo.get_user_by_email(db, payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=401,
            detail="Email ou mot de passe incorrect.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return AuthResponse(user=user, **_issue_tokens(user.id))


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)) -> TokenResponse:
    try:
        claims = decode_token(payload.refresh_token, expected_type="refresh")
        user_id = int(claims["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Jeton de renouvellement invalide ou expire",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    user = repo.get_user_by_id(db, user_id)
    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Utilisateur introuvable",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenResponse(**_issue_tokens(user.id))
