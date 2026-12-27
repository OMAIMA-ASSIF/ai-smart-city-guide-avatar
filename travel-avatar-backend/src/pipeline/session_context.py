"""Etat partage par session (un participant WebRTC = une session).

Ecrit par : M1 (landmark), M4 via le message `preferences` (preferences), M3 (itinerary, step_index).
Lu par : M2 (indice de reconnaissance dans le prompt), M3 (preferences), M5.
Les valeurs sont des dict simples (memes champs que messages.py) pour rester decouplees.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class SessionContext:
    session_id: str
    participant_id: str = "default"
    language: str = "en"
    landmark: Optional[dict[str, Any]] = None  # LandmarkResult (model_dump)
    preferences: Optional[dict[str, Any]] = None  # Preferences (model_dump)
    itinerary: Optional[dict[str, Any]] = None  # ItineraryData (model_dump)
    step_index: int = 0
    created_at: float = field(default_factory=time.time)
    destination_ids: tuple[str, ...] = ()

    def landmark_hint(self) -> Optional[str]:
        """Phrase a ajouter a la question de l'utilisateur selon le statut de reconnaissance.

        Version de depart en anglais ; M2 la remplace par des versions par langue
        (src/rag/prompts/hints.py).
        """
        if not self.landmark:
            return None
        status = self.landmark.get("status")
        landmark = self.landmark.get("landmark") or {}
        if status == "recognized" and landmark:
            return f"[Context: the user's photo shows {landmark.get('name')} in {landmark.get('city')}.]"
        if status == "uncertain":
            names = [c.get("name") for c in self.landmark.get("top_k", [])[:3] if c.get("name")]
            return (
                "[Context: the user's photo could not be identified with certainty. "
                f"Possible places: {', '.join(names)}. Do not assert which one it is; ask the user.]"
            )
        if status == "unknown":
            return "[Context: the user's photo could not be identified.]"
        return None


class SessionStore:
    """Registre en memoire des sessions actives (thread-safe)."""

    def __init__(self) -> None:
        self._sessions: dict[str, SessionContext] = {}
        self._lock = threading.Lock()

    def get_or_create(self, session_id: str, **defaults: Any) -> SessionContext:
        with self._lock:
            session = self._sessions.get(session_id)
            if session is None:
                session = SessionContext(session_id=session_id, **defaults)
                self._sessions[session_id] = session
            return session

    def get(self, session_id: str) -> Optional[SessionContext]:
        with self._lock:
            return self._sessions.get(session_id)

    def remove(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def __len__(self) -> int:
        with self._lock:
            return len(self._sessions)


# Instance partagee par le backend. A vider a la deconnexion : sessions.remove(session_id)
sessions = SessionStore()
