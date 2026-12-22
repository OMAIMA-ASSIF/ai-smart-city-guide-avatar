"""Grounding material for each visit, in the exact order selected by the solver."""

from dataclasses import dataclass

from loguru import logger

from src.pipeline.messages import Step
from src.planner.models import Itinerary


@dataclass(frozen=True)
class StepScript:
    day: int
    step: Step
    facts: str
    passages: tuple


def build_step_script(day, step, city_id, lang, retriever=None):
    poi = step.poi
    templates = {
        "fr": "Étape {n} : {name}. La visite est prévue à {time} pour {minutes} minutes.",
        "en": "Stop {n}: {name}. The visit starts at {time} and lasts {minutes} minutes.",
        "ar": "المحطة {n}، {name}. تبدأ الزيارة الساعة {time} وتستغرق {minutes} دقيقة.",
    }
    facts = templates.get(lang, templates["en"]).format(
        n=step.index + 1, name=poi.name, time=step.arrival, minutes=step.visit_minutes)
    passages = ()
    if retriever is not None and poi.landmark_id:
        try:
            hits = retriever.search(poi.name, lang=lang, landmark_id=poi.landmark_id, city_id=city_id, k=3)
            passages = tuple(p for p in hits if p.landmark_id == poi.landmark_id and p.source_url and p.text)
        except Exception as exc:
            logger.warning("Narration retrieval unavailable: {}", type(exc).__name__)
    return StepScript(day, step, facts, passages)


def build_step_scripts(itinerary: Itinerary, lang: str, retriever=None) -> list[StepScript]:
    return [build_step_script(day.day, step, day.city_id, lang, retriever)
            for day in itinerary.days for step in day.steps]

class CorpusPassages:
    """Read M2's local documents when a vector retriever is not installed."""

    def __init__(self, directory):
        self.directory = directory

    def search(self, query, *, lang, landmark_id, city_id, k):
        from src.knowledge.loader import load_document
        from src.knowledge.chunking import split

        if not landmark_id or not all(c.isalnum() or c == "-" for c in landmark_id):
            return []
        files = sorted((self.directory / landmark_id).glob("*.md"),
                       key=lambda p: (not p.name.startswith(lang + "_"), p.name))
        for path in files:
            doc = load_document(path)
            if doc.landmark_id == landmark_id and doc.city_id == city_id:
                return split(doc)[:k]
        return []
