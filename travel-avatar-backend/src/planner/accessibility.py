"""Hard accessibility rules and soft preferences for the day planner."""

from src.pipeline.messages import Accessibility
from src.planner.models import Poi, Preferences


def meets_accessibility(poi: Poi, requirements: Accessibility) -> bool:
    return not requirements.step_free_only or (
        poi.accessibility.step_free is True and poi.accessibility.many_stairs is not True
    )


def is_accessible(poi: Poi, prefs: Preferences) -> bool:
    return meets_accessibility(poi, prefs.accessibility)


def penalty(poi: Poi, prefs: Preferences) -> float:
    access = poi.accessibility
    cost = 0.25 if access.step_free is None else 0.0
    if prefs.pace == "relaxed" or prefs.accessibility.rest_breaks:
        cost += sum(flag is True for flag in (access.many_stairs, access.uneven_terrain))
        if prefs.accessibility.rest_breaks and access.rest_spots is not True:
            cost += 0.5
    return cost
