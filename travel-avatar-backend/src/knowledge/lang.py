"""Langues du guide : profils STT/TTS et detection automatique simple (fr, en, ar)."""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class LangProfile:
    code: str
    stt_language: str
    tts_language: str
    voice_id: str | None     # voix Cartesia (meme identifiant que service_factory.VOICE_IDS)
    direction: str           # "ltr" ou "rtl"


LANG_PROFILES = {
    "fr": LangProfile("fr", "fr", "fr", "fbc431c6-7d79-4ef5-b1bb-aab9f579c690", "ltr"),
    "en": LangProfile("en", "en", "en", "1fcd23d0-bf12-4896-8f60-4f21ef5c9b98", "ltr"),
    "ar": LangProfile("ar", "ar", "ar", "db873303-3a70-4d9d-867a-0d70a6377195", "rtl"),
}

_AR = re.compile(r"[\u0600-\u06FF]")
_FR_WORDS = {
    "le", "la", "les", "des", "est", "une", "un", "et", "où", "ou", "quel", "quelle",
    "quels", "quelles", "pour", "dans", "que", "qui", "quoi", "comment", "combien",
    "quand", "ce", "cette", "ces", "mon", "ma", "mes", "je", "tu", "vous", "nous",
    "avec", "sur", "au", "aux", "du", "de", "par", "pas", "ne", "se", "son", "sa",
    "ses", "sont", "bonjour", "merci", "veux", "voudrais", "peux", "pouvez",
    "savoir", "itinéraire", "itineraire",
}
# "a" est volontairement absent : c'est aussi un mot francais (avoir) et un nom de lieu frequent.
_EN_WORDS = {
    "the", "is", "are", "what", "where", "and", "of", "to", "in", "for", "how",
    "this", "that", "can", "you", "with", "please", "tell", "me", "about", "which",
    "when", "who", "why", "do", "does", "i", "would", "like", "know", "hello",
    "thanks", "itinerary",
}


def detect_language(text: str, default: str = "fr") -> str:
    """Detecte fr, en ou ar ; renvoie `default` si l'indice est absent ou ambigu.

    L'arabe est reconnu a la part de lettres arabes (> 30 % des lettres).
    Pour le francais et l'anglais, on compte les mots outils : en cas d'egalite
    (texte court, noms propres seuls, texte mixte), on conserve la langue par defaut.
    """
    if not text or not text.strip():
        return default
    letters = [c for c in text if c.isalpha()]
    if letters and len(_AR.findall(text)) / len(letters) > 0.3:
        return "ar"
    words = re.findall(r"[^\W\d_]+", text.lower())
    fr = sum(w in _FR_WORDS for w in words)
    en = sum(w in _EN_WORDS for w in words)
    if fr == en:
        return default
    return "fr" if fr > en else "en"


_HINT_SUFFIX = re.compile(r"\n\n\[[^\n]*\]\s*$")


def detect_message_language(text: str, default: str = "fr") -> str:
    """Comme detect_language, apres retrait de l'indice de reconnaissance ajoute par M2."""
    return detect_language(_HINT_SUFFIX.sub("", text or ""), default)
