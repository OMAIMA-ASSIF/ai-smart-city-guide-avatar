import re
from dataclasses import dataclass


@dataclass(frozen=True)
class LangProfile:
    code: str
    stt_language: str
    tts_language: str
    voice_id: str | None     # à remplir depuis service_factory.py
    direction: str           # "ltr" ou "rtl"


LANG_PROFILES = {
    "fr": LangProfile("fr", "fr", "fr", None, "ltr"),
    "en": LangProfile("en", "en", "en", None, "ltr"),
    "ar": LangProfile("ar", "ar", "ar", None, "rtl"),   # voix à valider chez Cartesia
}

_AR = re.compile(r"[\u0600-\u06FF]")
_FR_WORDS = {"le", "la", "les", "des", "est", "une", "un", "et", "où", "quel", "pour", "dans", "que"}
_EN_WORDS = {"the", "is", "are", "what", "where", "and", "of", "to", "in", "for", "a", "how"}


def detect_language(text: str, default: str = "fr") -> str:
    letters = [c for c in text if c.isalpha()]
    if letters and len(_AR.findall(text)) / len(letters) > 0.3:
        return "ar"
    words = re.findall(r"\w+", text.lower())
    fr = sum(w in _FR_WORDS for w in words)
    en = sum(w in _EN_WORDS for w in words)
    if fr == en:
        return default
    return "fr" if fr > en else "en"