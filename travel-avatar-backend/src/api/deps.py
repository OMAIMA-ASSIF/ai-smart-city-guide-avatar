"""Fournisseurs de dependances FastAPI : les services sont crees dans main.py (lifespan) et
ranges dans app.state ; les routers les recuperent ici.

    @router.post('/identify')
    async def identify(recognizer = Depends(get_recognizer)): ...
"""

from __future__ import annotations

from collections.abc import Generator

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from ..db import repositories as repo
from ..db.models import User
from ..db.session import SessionLocal
from ..security.jwt import decode_token


def _get(request: Request, name: str):
    service = getattr(request.app.state, name, None)
    if service is None:
        raise HTTPException(status_code=503, detail=f"Service '{name}' indisponible")
    return service


def get_recognizer(request: Request):  # M1 : build_recognizer(config)
    return _get(request, "recognizer")


def get_retriever(request: Request):  # M2 : build_retriever(config)
    return _get(request, "retriever")


def get_planner(request: Request):  # M3 : build_planner(config)
    return _get(request, "planner")


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


_bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(
        status_code=401,
        detail="Authentification requise",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or not credentials.credentials:
        raise unauthorized

    try:
        payload = decode_token(credentials.credentials, expected_type="access")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Jeton invalide ou expire",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    user = repo.get_user_by_id(db, user_id)
    if user is None:
        raise unauthorized
    return user
