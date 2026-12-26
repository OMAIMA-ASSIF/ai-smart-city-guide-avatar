"""Tests de l'observateur de latence Pipecat et de l'evaluation p50/p95 (M5)."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from pipecat.frames.frames import (
    EndFrame,
    LLMFullResponseStartFrame,
    OutputImageRawFrame,
    TextFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    UserStoppedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.observers.base_observer import FramePushed
from pipecat.processors.frame_processor import FrameDirection

from evaluation.latency.measure_latency import (
    load_scenarios,
    main as eval_main,
    measure,
)
from src.db import repositories as repo
from src.observability.latency import (
    LatencyObserver,
    build_langsmith_client,
    percentile,
)


def _push(frame, at_ms: float) -> FramePushed:
    return FramePushed(
        source=None,  # type: ignore[arg-type]
        destination=None,  # type: ignore[arg-type]
        frame=frame,
        direction=FrameDirection.DOWNSTREAM,
        timestamp=int(round(at_ms * 1_000_000)),
    )


async def _replay_turn(observer: LatencyObserver, start_ms: float, *, video: bool = True) -> None:
    await observer.on_push_frame(_push(VADUserStoppedSpeakingFrame(), start_ms))
    await observer.on_push_frame(
        _push(
            TranscriptionFrame(text="Montre-moi la Koutoubia", user_id="u1", timestamp="t"),
            start_ms + 200,
        )
    )
    await observer.on_push_frame(_push(LLMFullResponseStartFrame(), start_ms + 210))
    await observer.on_push_frame(_push(TextFrame("Voici la Koutoubia."), start_ms + 700))
    await observer.on_push_frame(
        _push(TTSAudioRawFrame(audio=b"\x00\x00", sample_rate=16000, num_channels=1), start_ms + 900)
    )
    if video:
        await observer.on_push_frame(
            _push(OutputImageRawFrame(image=b"\x00\x00\x00\x00", size=(2, 2), format="RGB"), start_ms + 1300)
        )


@pytest.fixture
def db(app):
    from src.db.session import SessionLocal

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


async def test_observer_records_per_turn_latencies_and_writes_session_log(db):
    session = SimpleNamespace(
        session_id="obs-session-1",
        language="fr",
        landmark={"status": "recognized", "landmark": {"id": "koutoubia"}},
        itinerary={"itinerary_id": "itin-42"},
    )
    observer = LatencyObserver(
        session_id=session.session_id,
        session=session,
        language="fr",
        participant_id="default",
        auto_langsmith=False,
    )

    await observer.on_push_frame(_push(VADUserStoppedSpeakingFrame(), 1000.0))
    # Doublons pour un meme tour : seconde frame utilisateur ignoree, frame deja vue ignoree.
    await observer.on_push_frame(_push(UserStoppedSpeakingFrame(), 1000.0))
    first_transcript = TranscriptionFrame(text="Montre-moi la Koutoubia", user_id="u1", timestamp="t")
    await observer.on_push_frame(_push(first_transcript, 1200.0))
    await observer.on_push_frame(_push(first_transcript, 1210.0))
    await observer.on_push_frame(
        _push(TranscriptionFrame(text="doublon", user_id="u1", timestamp="t"), 1220.0)
    )
    await observer.on_push_frame(_push(LLMFullResponseStartFrame(), 1210.0))
    await observer.on_push_frame(_push(TextFrame("Voici la Koutoubia."), 1700.0))
    await observer.on_push_frame(
        _push(TTSAudioRawFrame(audio=b"\x00\x00", sample_rate=16000, num_channels=1), 1900.0)
    )
    await observer.on_push_frame(
        _push(OutputImageRawFrame(image=b"\x00\x00\x00\x00", size=(2, 2), format="RGB"), 2300.0)
    )

    assert len(observer.turns) == 1
    turn = observer.turns[0]
    assert turn.turn == 1 and turn.language == "fr"
    assert turn.stt_ms == 200.0
    assert turn.llm_first_ms == 500.0
    assert turn.tts_ms == 200.0
    assert turn.video_ms == 400.0
    assert turn.total_ms == 1300.0
    assert turn.recorded_at

    # Deuxieme tour : ajoute au meme SessionLog (une ligne par session).
    await _replay_turn(observer, 5000.0)
    assert [t.turn for t in observer.turns] == [1, 2]

    entries = repo.list_session_latencies(db, session.session_id)
    session_log = repo.get_session_log(db, session.session_id)
    assert session_log is not None
    assert session_log.language == "fr"
    assert session_log.landmark_id == "koutoubia"
    assert session_log.itinerary_id == "itin-42"
    assert session_log.user_id is None  # session anonyme
    assert len(entries) == 2
    assert entries[0]["stt_ms"] == 200.0
    assert entries[0]["total_ms"] == 1300.0
    assert entries[1]["turn"] == 2


async def test_partial_turn_is_flushed_on_next_turn_and_end_frame(db):
    session = SimpleNamespace(session_id="obs-partial", language="en")
    observer = LatencyObserver(
        session_id=session.session_id,
        session=session,
        language="en",
        auto_langsmith=False,
    )
    await _replay_turn(observer, 0.0, video=False)
    # Le tour incomplet est clôture quand l'utilisateur reprend la parole.
    await _replay_turn(observer, 5000.0, video=True)
    await observer.on_push_frame(_push(EndFrame(), 6000.0))
    # Rien de plus a finaliser apres EndFrame.
    await observer.on_push_frame(_push(EndFrame(), 6100.0))

    assert [t.turn for t in observer.turns] == [1, 2]
    assert observer.turns[0].video_ms is None
    assert observer.turns[0].total_ms == 900.0
    assert observer.turns[1].video_ms == 400.0

    # Un tour commence sans video est aussi enregistre par aclose().
    await observer.on_push_frame(_push(VADUserStoppedSpeakingFrame(), 7000.0))
    await observer.on_push_frame(
        _push(TranscriptionFrame(text="Fin", user_id="u", timestamp="t"), 7100.0)
    )
    await observer.aclose()
    assert [t.turn for t in observer.turns] == [1, 2, 3]
    assert observer.turns[2].stt_ms == 100.0 and observer.turns[2].tts_ms is None
    assert len(repo.list_session_latencies(db, session.session_id)) == 3


async def test_observer_associates_existing_user_and_ignores_empty_turn(db, app):
    user = repo.create_user(
        db,
        name="Amina",
        email="latency@example.com",
        password_hash="hash",
        language="ar",
    )
    session = SimpleNamespace(session_id="obs-user", language="ar")
    observer = LatencyObserver(
        session_id=session.session_id,
        session=session,
        language="ar",
        participant_id=str(user.id),
        auto_langsmith=False,
    )
    # Frames utilisateur sans transcription : pas de tour enregistre.
    await observer.on_push_frame(_push(VADUserStoppedSpeakingFrame(), 0.0))
    await observer.on_push_frame(_push(EndFrame(), 10.0))
    assert observer.turns == []

    await _replay_turn(observer, 100.0)
    session_log = repo.get_session_log(db, session.session_id)
    assert session_log is not None and session_log.user_id == user.id
    assert repo.list_session_latencies(db, session.session_id)[0]["video_ms"] == 400.0


async def test_langsmith_optional_and_non_blocking():
    calls: list[dict] = []

    class FakeClient:
        def create_run(self, **kwargs):
            calls.append(kwargs)

    observer = LatencyObserver(
        session_id="obs-langsmith",
        language="en",
        persist=False,
        langsmith_client=FakeClient(),
        langsmith_project="projet-test",
        auto_langsmith=False,
    )
    await _replay_turn(observer, 0.0)
    assert calls == []
    await observer.aclose()
    assert len(calls) == 1
    call = calls[0]
    assert call["name"] == "latency.turn" and call["run_type"] == "chain"
    assert call["project_name"] == "projet-test"
    assert call["inputs"]["session_id"] == "obs-langsmith"
    assert call["outputs"]["total_ms"] == 1300.0
    assert call["end_time"] >= call["start_time"]
    assert "latency" in call["tags"]


async def test_langsmith_error_does_not_break_turn():
    class BrokenClient:
        def create_run(self, **kwargs):
            raise RuntimeError("reseau indisponible")

    observer = LatencyObserver(
        session_id="obs-broken",
        language="fr",
        persist=False,
        langsmith_client=BrokenClient(),
        auto_langsmith=False,
    )
    await _replay_turn(observer, 0.0)
    await observer.aclose()
    assert len(observer.turns) == 1


def test_build_langsmith_client_respects_env(monkeypatch):
    monkeypatch.delenv("LANGSMITH_API_KEY", raising=False)
    assert build_langsmith_client() is None
    monkeypatch.setenv("LANGSMITH_API_KEY", "cle-factice")
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    assert build_langsmith_client() is None


def test_percentile_linear_interpolation():
    assert percentile([10.0], 50) == 10.0
    assert percentile([1, 2, 3, 4], 50) == 2.5
    assert percentile([1, 2, 3, 4], 95) == pytest.approx(3.85)
    with pytest.raises(ValueError):
        percentile([], 50)
    with pytest.raises(ValueError):
        percentile([1], 101)


async def test_evaluation_scenario_produces_p50_p95():
    scenarios = load_scenarios()
    assert len(scenarios) == 12
    records, summary = await measure(scenarios)
    assert len(records) == 12
    assert {r["language"] for r in records} == {"fr", "en", "ar"}
    for record, scenario in zip(records, scenarios, strict=True):
        assert record["stt_ms"] == scenario["stage_ms"]["stt"]
        assert record["llm_first_ms"] == scenario["stage_ms"]["llm_first"]
        assert record["tts_ms"] == scenario["stage_ms"]["tts"]
        assert record["video_ms"] == scenario["stage_ms"]["video"]
        assert record["total_ms"] == sum(scenario["stage_ms"].values())
    assert summary["stt_ms"]["p50"] == 202.5
    assert summary["stt_ms"]["p95"] == 269.0
    assert summary["total_ms"]["p50"] == 1375.0
    assert summary["total_ms"]["p95"] == 1780.75


def test_evaluation_cli_writes_results(tmp_path, capsys):
    assert eval_main(["--out", str(tmp_path)]) == 0
    output = capsys.readouterr().out
    assert "| STT | 12 | 202.5 | 269.0 |" in output
    assert (tmp_path / "turns.csv").exists()
    assert (tmp_path / "summary.json").exists()
    rows = (tmp_path / "turns.csv").read_text(encoding="utf-8").splitlines()
    assert len(rows) == 13 and rows[0].startswith("turn,scenario_id,language")
