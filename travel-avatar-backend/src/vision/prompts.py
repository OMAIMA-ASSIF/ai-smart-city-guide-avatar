"""Phrases CLIP decrivant chaque lieu : elles completent la comparaison avec les photos de reference."""

from .schemas import Landmark


def prompts_for(landmark: Landmark) -> list[str]:
    """Phrases en anglais (CLIP comprend mieux l'anglais). `text_prompts["en"]` du catalogue les remplace."""
    custom = landmark.text_prompts.get("en")
    if custom:
        return list(custom)
    name = landmark.name.en
    city = landmark.city_id.replace("-", " ").title()
    if landmark.type == "city":
        return [f"a photo of {name}, a city in Morocco", f"a street in the medina of {name}, Morocco"]
    return [f"a photo of {name} in {city}, Morocco", f"{name}, {city}", f"a tourist photo of {name}, Morocco"]
