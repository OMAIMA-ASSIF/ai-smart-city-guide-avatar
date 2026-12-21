"""Modeles du catalogue M3 et contrats communs de planification."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

from src.pipeline.messages import DayPlan, ItineraryData, Leg, Preferences, Step

__all__ = ["DayPlan", "Itinerary", "Leg", "Poi", "Preferences", "Step"]

ClockTime = Annotated[str, Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]
Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class PoiAccessibility(BaseModel):
    step_free: bool | None = None
    many_stairs: bool | None = None
    uneven_terrain: bool | None = None
    rest_spots: bool | None = None


class Poi(BaseModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    city_id: str = Field(min_length=1)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    categories: list[str] = Field(min_length=1)
    tags: list[str] = Field(default_factory=list)
    visit_minutes: int = Field(gt=0)
    open_hours: dict[Weekday, list[tuple[ClockTime, ClockTime]]] = Field(default_factory=dict)
    closed_days: list[Weekday] = Field(default_factory=list)
    price_mad: float | None = Field(default=None, ge=0)
    accessibility: PoiAccessibility = Field(default_factory=PoiAccessibility)
    popularity: float = Field(ge=0, le=1)
    landmark_id: str | None = None
    corpus_id: str | None = None
    best_time: str | None = None

    @model_validator(mode="after")
    def check_hours(self):
        for day, slots in self.open_hours.items():
            if slots and day in self.closed_days:
                raise ValueError(f"{day} is marked both open and closed")
            for start, end in slots:
                if start >= end:
                    raise ValueError(f"Invalid opening interval for {day}: {start}-{end}")
        return self


class ConstraintResult(BaseModel):
    constraint: str
    satisfied: bool
    reason: str


class Itinerary(ItineraryData):
    constraints_report: list[ConstraintResult] = Field(default_factory=list)
