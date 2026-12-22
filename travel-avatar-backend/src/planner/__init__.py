from pathlib import Path

from .distance import build_distance_provider
from .intercity import Intercity
from .itinerary_service import ItineraryService
from .poi_repository import PoiRepository
from .scoring import ScoreWeights


def build_planner(config) -> ItineraryService:
    directory = Path(config.DATA_DIR) / "planner"
    return ItineraryService(PoiRepository(directory), build_distance_provider(config),
                            Intercity(directory / "intercity.json"), ScoreWeights.from_config(config))
