from .ar import PROMPT as PROMPT_AR
from .en import PROMPT as PROMPT_EN
from .fr import PROMPT as PROMPT_FR
from .hints import format_landmark_hint

# PROMPTS est conservé pour le code qui l'importe déjà.
PROMPTS = {"fr": PROMPT_FR, "en": PROMPT_EN, "ar": PROMPT_AR}


def get_prompt(language: str) -> str:
    return PROMPTS.get(language, PROMPT_FR)


__all__ = ["PROMPTS", "get_prompt", "format_landmark_hint"]
