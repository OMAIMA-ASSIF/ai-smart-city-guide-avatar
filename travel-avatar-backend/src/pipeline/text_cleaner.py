import re

_LINK = re.compile(r"\[([^\]]+)\]\([^)]+\)")          # [texte](url) -> texte
_HEADING = re.compile(r"^\s{0,3}#{1,6}\s*", re.M)     # # Titre
_BULLET = re.compile(r"^\s*[-*•]\s+", re.M)           # - item
_EMPHASIS = re.compile(r"(\*\*|__|\*|_|`)")           # gras, italique, code
_EMOJI = re.compile(
    "[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF]+",
    flags=re.UNICODE,
)
_SPACES = re.compile(r"[ \t]+")


def clean_for_tts(text: str, lang: str = "fr") -> str:
    """Retire le markdown mais conserve / & + $ %, les heures et les chiffres."""
    text = _LINK.sub(r"\1", text)
    text = _HEADING.sub("", text)
    text = _BULLET.sub("", text)
    text = _EMPHASIS.sub("", text)
    text = _EMOJI.sub("", text)
    text = _SPACES.sub(" ", text)
    return text  # pas de strip() : en streaming, les espaces séparent les mots