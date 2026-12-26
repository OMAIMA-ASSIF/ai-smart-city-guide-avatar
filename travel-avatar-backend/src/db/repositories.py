from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Favorite, Itinerary, SessionLog, User


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))


def get_user_by_id(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def create_user(db: Session, *, name: str, email: str, password_hash: str, language: str = "fr") -> User:
    user = User(
        name=name.strip(),
        email=email.strip().lower(),
        password_hash=password_hash,
        language=language,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def update_user(db: Session, user: User, *, name: str | None = None, language: str | None = None) -> User:
    if name is not None:
        user.name = name.strip()
    if language is not None:
        user.language = language
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def get_user_stats(db: Session, user_id: int) -> dict[str, int]:
    itineraries = db.scalar(
        select(func.count(Itinerary.id)).where(Itinerary.user_id == user_id)
    ) or 0
    favorites = db.scalar(
        select(func.count(Favorite.id)).where(Favorite.user_id == user_id)
    ) or 0
    trips = db.scalar(
        select(func.count(SessionLog.id)).where(SessionLog.user_id == user_id)
    ) or 0
    landmarks_identified = db.scalar(
        select(func.count(SessionLog.id)).where(
            SessionLog.user_id == user_id,
            SessionLog.landmark_id.is_not(None),
        )
    ) or 0
    return {
        "trips": int(trips),
        "favorites": int(favorites),
        "itineraries": int(itineraries),
        "landmarks_identified": int(landmarks_identified),
    }


def _itinerary_to_dict(item: Itinerary) -> dict[str, Any]:
    try:
        preferences = json.loads(item.preferences_json or "{}")
    except json.JSONDecodeError:
        preferences = {}
    try:
        itinerary = json.loads(item.itinerary_json or "{}")
    except json.JSONDecodeError:
        itinerary = {}
    return {
        "id": item.id,
        "title": item.title,
        "preferences": preferences,
        "itinerary": itinerary,
        "created_at": item.created_at,
    }


def create_itinerary(
    db: Session,
    *,
    user_id: int,
    title: str,
    preferences: dict[str, Any],
    itinerary: dict[str, Any],
) -> dict[str, Any]:
    item = Itinerary(
        user_id=user_id,
        title=title.strip()[:200] or "Itineraire",
        preferences_json=json.dumps(preferences, ensure_ascii=False),
        itinerary_json=json.dumps(itinerary, ensure_ascii=False),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _itinerary_to_dict(item)


def list_itineraries(db: Session, user_id: int) -> list[dict[str, Any]]:
    items = db.scalars(
        select(Itinerary)
        .where(Itinerary.user_id == user_id)
        .order_by(Itinerary.created_at.desc(), Itinerary.id.desc())
    ).all()
    return [_itinerary_to_dict(item) for item in items]


def get_itinerary(db: Session, user_id: int, itinerary_id: int) -> Itinerary | None:
    return db.scalar(
        select(Itinerary).where(
            Itinerary.id == itinerary_id,
            Itinerary.user_id == user_id,
        )
    )


def delete_itinerary(db: Session, user_id: int, itinerary_id: int) -> bool:
    item = get_itinerary(db, user_id, itinerary_id)
    if item is None:
        return False
    db.delete(item)
    db.commit()
    return True


def add_favorite(db: Session, user_id: int, poi_id: str) -> Favorite:
    existing = db.scalar(
        select(Favorite).where(
            Favorite.user_id == user_id,
            Favorite.poi_id == poi_id,
        )
    )
    if existing:
        return existing
    favorite = Favorite(user_id=user_id, poi_id=poi_id)
    db.add(favorite)
    db.commit()
    db.refresh(favorite)
    return favorite


def remove_favorite(db: Session, user_id: int, poi_id: str) -> bool:
    favorite = db.scalar(
        select(Favorite).where(
            Favorite.user_id == user_id,
            Favorite.poi_id == poi_id,
        )
    )
    if favorite is None:
        return False
    db.delete(favorite)
    db.commit()
    return True


def list_favorites(db: Session, user_id: int) -> list[str]:
    return list(
        db.scalars(
            select(Favorite.poi_id)
            .where(Favorite.user_id == user_id)
            .order_by(Favorite.created_at.desc())
        ).all()
    )


def get_session_log(db: Session, session_id: str) -> SessionLog | None:
    """Dernier journal de session pour un identifiant de session WebRTC."""
    return db.scalar(
        select(SessionLog)
        .where(SessionLog.session_id == session_id)
        .order_by(SessionLog.id.desc())
    )


def append_session_latency(
    db: Session,
    *,
    session_id: str,
    record: dict[str, Any],
    language: str = "en",
    user_id: int | None = None,
    landmark_id: str | None = None,
    itinerary_id: str | None = None,
) -> SessionLog:
    """Ajoute une mesure de latence de tour au SessionLog de la session."""
    session_log = get_session_log(db, session_id)
    if session_log is None:
        safe_user_id = user_id if user_id is not None and db.get(User, user_id) else None
        session_log = SessionLog(
            session_id=session_id,
            user_id=safe_user_id,
            language=language,
            landmark_id=landmark_id,
            itinerary_id=itinerary_id,
            latency_json="[]",
        )
        db.add(session_log)
    else:
        if session_log.user_id is None and user_id is not None and db.get(User, user_id):
            session_log.user_id = user_id
        if language:
            session_log.language = language
        if landmark_id:
            session_log.landmark_id = landmark_id
        if itinerary_id:
            session_log.itinerary_id = itinerary_id
    try:
        entries = json.loads(session_log.latency_json or "[]")
    except json.JSONDecodeError:
        entries = []
    if not isinstance(entries, list):
        entries = []
    entries.append(record)
    session_log.latency_json = json.dumps(entries, ensure_ascii=False)
    db.commit()
    db.refresh(session_log)
    return session_log


def list_session_latencies(db: Session, session_id: str) -> list[dict[str, Any]]:
    """Relecture des latences par tour enregistrees pour une session."""
    session_log = get_session_log(db, session_id)
    if session_log is None:
        return []
    try:
        entries = json.loads(session_log.latency_json or "[]")
    except json.JSONDecodeError:
        return []
    return entries if isinstance(entries, list) else []
