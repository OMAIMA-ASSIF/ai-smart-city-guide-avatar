"""Handler de photo du pipeline : message pour le client, phrase pour l'avatar, etat de session."""

import pytest

from src.pipeline.landmark_handler import (
    city_display_name,
    error_sentence,
    handle_image,
    make_image_hook,
    spoken_sentence,
    to_landmark_result,
)
from src.pipeline.messages import LandmarkResult, MessageType
from src.pipeline.session_context import SessionContext
from src.vision.registry import LandmarkRegistry
from src.vision.schemas import LandmarkCandidate, RecognitionResult, Thresholds

REGISTRY = LandmarkRegistry.from_file()
THRESHOLDS = Thresholds(hi=0.45, lo=0.40, margin=0.03)
IDS = ["koutoubia", "bahia-palace", "bab-agnaou"]


def _result(status, lang="en"):
    top_k = [LandmarkCandidate(id=i, name=REGISTRY.get(i).name_for(lang), score=0.5 - 0.03 * n)
             for n, i in enumerate(IDS)]
    landmark = REGISTRY.get("koutoubia") if status == "recognized" else None
    return RecognitionResult(status=status, landmark=landmark, top_k=top_k, thresholds=THRESHOLDS, latency_ms=9)


class FakeRecognizer:
    def __init__(self, status="recognized", fail=False):
        self.status, self.fail, self.calls = status, fail, []

    def identify(self, image_bytes, lang="en"):
        self.calls.append(lang)
        if self.fail:
            raise ValueError("image illisible")
        return _result(self.status, lang)


def test_city_display_name():
    assert city_display_name("marrakech") == "Marrakech" and city_display_name("el-jadida") == "El Jadida"


def test_conversion_follows_the_contract():
    contract = to_landmark_result(_result("recognized", "fr"), image_id="img-1")
    assert isinstance(contract, LandmarkResult)
    assert contract.landmark.name == "Mosquée Koutoubia" and contract.landmark.city == "Marrakech"
    assert contract.image_id == "img-1" and contract.thresholds.hi == 0.45
    assert to_landmark_result(_result("uncertain")).landmark is None


async def test_recognized_photo_updates_the_session_and_builds_message_and_sentence():
    session = SessionContext(session_id="s1", language="fr")
    recognizer = FakeRecognizer("recognized")
    message, sentence = await handle_image(b"x", session, recognizer)
    assert message["type"] == MessageType.LANDMARK_RESULT and message["status"] == "recognized"
    assert message["image_id"].startswith("img-")
    assert recognizer.calls == ["fr"]  # la langue de la session est utilisee
    assert "Mosquée Koutoubia" in sentence and "Marrakech" in sentence
    assert session.landmark["status"] == "recognized"
    assert "Mosquée Koutoubia" in session.landmark_hint()  # M2 lit l'indice dans la session


async def test_uncertain_photo_lists_three_places_and_stays_prudent():
    session = SessionContext(session_id="s1", language="en")
    message, sentence = await handle_image(b"x", session, FakeRecognizer("uncertain"))
    assert message["landmark"] is None
    assert all(name in sentence for name in ("Koutoubia Mosque", "Bahia Palace", "Bab Agnaou"))
    assert "or" in sentence and "Do not assert" in session.landmark_hint()


async def test_unknown_photo():
    session = SessionContext(session_id="s1", language="en")
    message, sentence = await handle_image(b"x", session, FakeRecognizer("unknown"))
    assert message["status"] == "unknown" and "don't recognize" in sentence
    assert "could not be identified" in session.landmark_hint()


async def test_unreadable_image_gives_no_message_and_clears_the_session():
    session = SessionContext(session_id="s1", language="ar")
    session.landmark = {"status": "recognized"}
    message, sentence = await handle_image(b"x", session, FakeRecognizer(fail=True))
    assert message is None and sentence == error_sentence("ar") and session.landmark is None


async def test_explicit_language_wins_over_the_session_and_unknown_language_falls_back():
    session = SessionContext(session_id="s1", language="fr")
    recognizer = FakeRecognizer()
    await handle_image(b"x", session, recognizer, lang="ar")
    await handle_image(b"x", SessionContext(session_id="s2", language="de"), recognizer)
    assert recognizer.calls == ["ar", "en"]


def test_spoken_sentences_exist_in_the_three_languages():
    for lang in ("fr", "en", "ar"):
        for status in ("recognized", "uncertain", "unknown"):
            contract = to_landmark_result(_result(status, lang))
            assert spoken_sentence(contract, lang).strip()
        assert error_sentence(lang).strip()


async def test_hook_sends_what_the_handler_prepared():
    sent = []

    async def send(session, message, sentence):
        sent.append((session.session_id, message, sentence))

    hook = make_image_hook(FakeRecognizer("recognized"), send)
    session = SessionContext(session_id="s9", language="en")
    await hook(b"x", session)
    assert len(sent) == 1 and sent[0][0] == "s9"
    assert sent[0][1]["type"] == MessageType.LANDMARK_RESULT and "recognize" in sent[0][2]


@pytest.mark.parametrize("lang", ["fr", "en", "ar"])
async def test_hook_with_unreadable_image_still_speaks(lang):
    sent = []

    async def send(session, message, sentence):
        sent.append((message, sentence))

    await make_image_hook(FakeRecognizer(fail=True), send)(b"x", SessionContext(session_id="s", language=lang))
    assert sent == [(None, error_sentence(lang))]
