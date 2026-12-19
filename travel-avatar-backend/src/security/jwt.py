from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt

from ..config import config

ALGORITHM = "HS256"


def _create_token(subject: str | int, token_type: str, expires_delta: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(subject),
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, config.JWT_SECRET, algorithm=ALGORITHM)


def create_access_token(user_id: str | int) -> str:
    return _create_token(
        user_id,
        "access",
        timedelta(minutes=config.JWT_ACCESS_MINUTES),
    )


def create_refresh_token(user_id: str | int) -> str:
    return _create_token(
        user_id,
        "refresh",
        timedelta(days=config.JWT_REFRESH_DAYS),
    )


def decode_token(token: str, expected_type: str | None = None) -> dict:
    """Decode et verifie un JWT. Leve jwt.PyJWTError si invalide/expire/mauvais type."""
    payload = jwt.decode(token, config.JWT_SECRET, algorithms=[ALGORITHM])
    if expected_type is not None and payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("Type de jeton invalide")
    if not payload.get("sub"):
        raise jwt.InvalidTokenError("Jeton sans sujet")
    return payload
