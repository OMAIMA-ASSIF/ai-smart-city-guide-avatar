"""Contrats de messages (section 12 du guide).

GELE a la fin du sprint 0 : toute evolution passe par une pull request relue par les
membres concernes. Miroir TypeScript : travel-avatar-frontend/src/types/messages.ts

Convention : tous les index (etapes, jours) commencent a 0 ; l'interface affiche index + 1.
"""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class MessageType:
    """Valeur du champ `type` des messages echanges sur le data channel WebRTC."""

    # Existants dans la base
    STT_INTERIM = "stt_interim"
    STT_FINAL = "stt_final"
    LLM_CHUNK = "llm_chunk"
    LLM_COMPLETE = "llm_complete"
    GEOCODE_DATA = "geocode_data"
    # Backend -> client (nouveaux)
    LANDMARK_RESULT = "landmark_result"
    SOURCES = "sources"
    ITINERARY_DATA = "itinerary_data"
    STEP_FOCUS = "step_focus"
    STEP_DONE = "step_done"
    # Client -> backend
    IMAGE_CHUNK = "image_chunk"
    PREFERENCES = "preferences"
    STEP_CONTROL = "step_control"


Language = Literal["fr", "en", "ar"]
Gesture = Literal["point", "wave", "none"]


# --------------------------------------------------------------------------- preferences
class Accessibility(BaseModel):
    step_free_only: bool = False
    max_walk_km_per_day: Optional[float] = None
    rest_breaks: bool = False


class StartPoint(BaseModel):
    lat: float
    lng: float


class Preferences(BaseModel):
    """Client -> backend (message `preferences`) et corps de POST /api/itinerary."""

    city_ids: list[str] = Field(min_length=1)
    days: int = Field(default=1, ge=1, le=14)
    hours_per_day: float = Field(default=6, gt=0, le=16)
    start_time: str = Field(default="09:00", pattern=r"^\d{2}:\d{2}$")
    interests: list[str] = Field(default_factory=list)
    accessibility: Accessibility = Field(default_factory=Accessibility)
    pace: Literal["relaxed", "normal", "fast"] = "normal"
    transport: Literal["walk", "car", "taxi", "mixed"] = "walk"
    must_see: list[str] = Field(default_factory=list)
    exclude: list[str] = Field(default_factory=list)
    start_point: Optional[StartPoint] = None
    language: Language = "fr"


# --------------------------------------------------------------------------- landmark
class LandmarkRef(BaseModel):
    id: str
    name: str
    city: str
    lat: float
    lng: float


class Candidate(BaseModel):
    id: str
    name: str
    score: float


class Thresholds(BaseModel):
    hi: float
    lo: float
    margin: float


class LandmarkResult(BaseModel):
    """Backend -> client (message `landmark_result`) et reponse de POST /api/landmark/identify."""

    status: Literal["recognized", "uncertain", "unknown"]
    landmark: Optional[LandmarkRef] = None
    top_k: list[Candidate] = Field(default_factory=list, max_length=5)
    thresholds: Thresholds
    latency_ms: int = 0
    image_id: Optional[str] = None


# --------------------------------------------------------------------------- sources
class SourceItem(BaseModel):
    n: int
    title: str
    source_url: str
    license: str
    lang: str
    snippet: str


class Sources(BaseModel):
    """Backend -> client (message `sources`)."""

    answer_id: str
    items: list[SourceItem]


# --------------------------------------------------------------------------- itineraire
class PoiRef(BaseModel):
    id: str
    name: str
    lat: float
    lng: float
    category: str
    landmark_id: Optional[str] = None


class Leg(BaseModel):
    mode: str
    distance_m: int
    duration_min: int


class Step(BaseModel):
    index: int = Field(ge=0)
    poi: PoiRef
    arrival: str
    departure: str
    visit_minutes: int
    leg_from_previous: Optional[Leg] = None


class DayPlan(BaseModel):
    day: int = Field(ge=0)
    city_id: str
    steps: list[Step]


class Summary(BaseModel):
    days: int
    total_visit_min: int
    total_travel_min: int
    total_distance_km: float


class ItineraryData(BaseModel):
    """Backend -> client (message `itinerary_data`) et reponse de POST /api/itinerary."""

    itinerary_id: str
    summary: Summary
    days: list[DayPlan]
    geojson: dict[str, Any]
    warnings: list[str] = Field(default_factory=list)


class StepFocus(BaseModel):
    """Envoye juste avant que l'avatar commente l'etape."""

    itinerary_id: str
    day: int = Field(ge=0)
    index: int = Field(ge=0)
    poi_id: str
    lat: float
    lng: float
    gesture: Gesture = "point"
    speech_id: str


class StepDone(BaseModel):
    itinerary_id: str
    index: int = Field(ge=0)


class StepControl(BaseModel):
    """Client -> backend."""

    action: Literal["next", "previous", "repeat", "goto"]
    index: Optional[int] = Field(default=None, ge=0)


class ImageChunk(BaseModel):
    """Client -> backend. `session_id` et `image_id` evitent les collisions entre sessions."""

    session_id: Optional[str] = None
    image_id: Optional[str] = None
    index: int = Field(ge=0)
    total: int = Field(ge=1)
    chunk: str


def make_message(msg_type: str, payload: BaseModel | dict[str, Any] | None = None) -> dict[str, Any]:
    """Construit le dict envoye au client : {'type': ..., **champs}."""
    if payload is None:
        data: dict[str, Any] = {}
    elif isinstance(payload, BaseModel):
        data = payload.model_dump(mode="json")
    else:
        data = dict(payload)
    return {"type": msg_type, **data}
