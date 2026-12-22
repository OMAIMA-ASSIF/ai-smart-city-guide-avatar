"""Preference weights for ranking feasible visits."""

from dataclasses import dataclass

from src.planner.accessibility import penalty
from src.planner.models import Poi, Preferences


@dataclass(frozen=True)
class ScoreWeights:
    interest: float = 4.0
    popularity: float = 1.0
    must_see: float = 12.0
    accessibility: float = 1.0

    @classmethod
    def from_config(cls, config):
        weights = getattr(config, "PLANNER_SCORE_WEIGHTS", None)
        return cls(**weights) if weights else cls()


def score_poi(poi: Poi, prefs: Preferences, weights: ScoreWeights = ScoreWeights()) -> float:
    interests = set(prefs.interests)
    coverage = len(interests.intersection(poi.tags)) / max(1, len(interests))
    return (weights.interest * coverage + weights.popularity * poi.popularity
            + weights.must_see * (poi.id in prefs.must_see)
            - weights.accessibility * penalty(poi, prefs))
