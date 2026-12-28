"""Limitation de debit en memoire (M5) pour /auth et /api/landmark/identify.

Fenetre glissante par client (IP) et par portee ("auth", "landmark"). Le compteur est
range dans app.state pour etre isole entre instances FastAPI (et entre tests).
"""

from __future__ import annotations

import math
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import HTTPException, Request

from ..config import config


class SlidingWindowRateLimiter:
    """Fenetre glissante : au plus `limit` requetes sur `window_seconds` par cle."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_seconds: float) -> tuple[bool, float]:
        """Enregistre une requete ou refuse. Renvoie (autorise, delai avant reessai)."""
        if limit <= 0 or window_seconds <= 0:
            return True, 0.0
        now = self._clock()
        cutoff = now - window_seconds
        with self._lock:
            events = self._events.setdefault(key, deque())
            while events and events[0] <= cutoff:
                events.popleft()
            if len(events) >= limit:
                retry_after = max(0.0, events[0] + window_seconds - now)
                return False, retry_after
            events.append(now)
            return True, 0.0

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)


def get_rate_limiter(request: Request) -> SlidingWindowRateLimiter:
    limiter = getattr(request.app.state, "rate_limiter", None)
    if limiter is None:
        limiter = SlidingWindowRateLimiter()
        request.app.state.rate_limiter = limiter
    return limiter


def client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


def _enforce(request: Request, scope: str, limit: int) -> None:
    window = max(1, int(config.RATE_LIMIT_WINDOW_SECONDS))
    limiter = get_rate_limiter(request)
    allowed, retry_after = limiter.check(f"{scope}:{client_key(request)}", limit, window)
    if not allowed:
        seconds = max(1, math.ceil(retry_after))
        raise HTTPException(
            status_code=429,
            detail="Trop de requetes. Veuillez reessayer plus tard.",
            headers={"Retry-After": str(seconds)},
        )


def rate_limit_auth(request: Request) -> None:
    """Dependance FastAPI : limite les appels a /auth/*."""
    _enforce(request, "auth", int(config.AUTH_RATE_LIMIT))


def rate_limit_landmark(request: Request) -> None:
    """Dependance FastAPI : limite les appels a /api/landmark/identify."""
    _enforce(request, "landmark", int(config.LANDMARK_RATE_LIMIT))
