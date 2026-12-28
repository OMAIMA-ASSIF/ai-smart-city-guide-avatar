"""Tests M2 : detection de langue, profils STT/TTS, phrases parlées et prompts fr/en/ar."""

from types import SimpleNamespace

import pytest

from src.knowledge.lang import (
    LANG_PROFILES,
    detect_language,
    detect_message_language,
)
from src.pipeline.spoken_messages import MESSAGES, get_message
from src.pipeline.text_cleaner import clean_for_tts
from src.rag.prompts import PROMPTS, format_landmark_hint, get_prompt


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Où se trouve la mosquée Koutoubia ?", "fr"),
        ("Quel est le prix de l'entrée ?", "fr"),
        ("Prepare mon itineraire a Marrakech", "fr"),
        ("Where is the Koutoubia mosque?", "en"),
        ("How much is the entrance fee?", "en"),
        ("أين تقع مسجد الكتبية؟", "ar"),
        ("ما هو سعر الدخول إلى المتحف؟", "ar"),
    ],
)
def test_detect_language_fr_en_ar(text, expected):
    assert detect_language(text, default="en" if expected != "en" else "fr") == expected


def test_detect_language_keeps_default_when_ambiguous_or_empty():
    assert detect_language("", default="en") == "en"
    assert detect_language("   ", default="ar") == "ar"
    assert detect_language("Koutoubia 2026", default="fr") == "fr"
    assert detect_language("Marrakech", default="en") == "en"


def test_detect_language_handles_mixed_arabic_with_latin_name():
    assert detect_language("ما هي قصة Koutoubia؟", default="fr") == "ar"


def test_detect_message_language_ignores_trailing_landmark_hint():
    french_with_arabic_hint = (
        "Où est la mosquée ?\n\n[المكان المعروف: Koutoubia]"
    )
    assert detect_message_language(french_with_arabic_hint, default="ar") == "fr"
    assert detect_message_language("Where is the mosque?", default="fr") == "en"
    assert detect_message_language("أين المسجد؟", default="fr") == "ar"


def test_lang_profiles_have_expected_codes_direction_and_voices():
    assert set(LANG_PROFILES) == {"fr", "en", "ar"}
    for code, profile in LANG_PROFILES.items():
        assert profile.code == code
        assert profile.stt_language == code
        assert profile.tts_language == code
        assert profile.direction == ("rtl" if code == "ar" else "ltr")
        assert profile.voice_id and len(profile.voice_id) > 10
    voices = [profile.voice_id for profile in LANG_PROFILES.values()]
    assert len(set(voices)) == len(voices)


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
def test_spoken_messages_complete_in_each_language(lang):
    assert set(MESSAGES[lang]) == set(MESSAGES["fr"])
    for key in MESSAGES["fr"]:
        message = get_message(lang, key)
        assert message.strip()
    for key in ("landmark_recognized", "landmark_uncertain"):
        assert "Koutoubia" in get_message(lang, key, name="Koutoubia")


def test_spoken_messages_fall_back_to_french_for_unknown_language():
    assert get_message("de", "welcome") == MESSAGES["fr"]["welcome"]
    assert "مرحبًا" in get_message("ar", "welcome")


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
def test_prompt_exists_and_is_language_specific(lang):
    prompt = get_prompt(lang)
    assert prompt == PROMPTS[lang]
    assert "search_knowledge" in prompt


def test_prompts_are_distinct_and_arabic_uses_arabic_script():
    assert len({PROMPTS["fr"], PROMPTS["en"], PROMPTS["ar"]}) == 3
    assert "أجب بالعربية فقط" in PROMPTS["ar"]
    assert get_prompt("de") == PROMPTS["fr"]


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
@pytest.mark.parametrize("status", ["recognized", "uncertain", "unknown"])
def test_landmark_hints_are_formatted_in_requested_language(lang, status):
    landmark = SimpleNamespace(
        status=status,
        landmark=SimpleNamespace(name="Koutoubia") if status == "recognized" else None,
        top_k=[SimpleNamespace(name="Koutoubia"), SimpleNamespace(name="Bab Agnaou")],
    )
    hint = format_landmark_hint(SimpleNamespace(landmark=landmark), lang)
    expected = {
        "fr": {"recognized": "[Lieu reconnu", "uncertain": "incertain", "unknown": "non reconnu"},
        "en": {"recognized": "[Recognized place", "uncertain": "Uncertain", "unknown": "not recognized"},
        "ar": {"recognized": "[المكان المعروف", "uncertain": "غير مؤكد", "unknown": "لم يتم التعرف"},
    }
    assert expected[lang][status] in hint
    if status == "recognized":
        assert "Koutoubia" in hint
    elif status == "uncertain":
        assert "Koutoubia" in hint and "Bab Agnaou" in hint
    else:
        assert "Koutoubia" not in hint


def test_landmark_hint_empty_without_landmark():
    assert format_landmark_hint(SimpleNamespace(landmark=None), "ar") == ""


def test_tts_cleaner_keeps_arabic_text_and_figures():
    text = "## **سعر الدخول** 50 MAD، مفتوح 10h-18h و 24/7"
    cleaned = clean_for_tts(text, "ar")
    assert "#" not in cleaned and "**" not in cleaned
    assert "سعر الدخول" in cleaned and "50 MAD" in cleaned
    assert "10h-18h" in cleaned and "24/7" in cleaned
