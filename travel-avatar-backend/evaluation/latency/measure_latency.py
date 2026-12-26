"""Evaluation hors ligne des latences par tour (M5).

Le scenario scripte (`scenarios.json`) rejoue des tours FR/EN/AR dans
`LatencyObserver` avec des frames Pipecat simulees aux horodatages virtuels
indiques par chaque etape. Le script applique le meme code de mesure que le
pipeline reel, puis publie p50 et p95 par etape dans un tableau Markdown et
ecrit `turns.csv` + `summary.json`.

Aucun service externe n'est appele : ces chiffres valident l'instrumentation
et servent de reference reproductible ; les mesures des fournisseurs reels
sont enregistrees dans SessionLog et LangSmith pendant la demonstration.

Depuis travel-avatar-backend/ :
    python evaluation/latency/measure_latency.py --out evaluation/latency/results/2026-12-26
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import sys
from datetime import date
from pathlib import Path
from statistics import mean
from typing import Any

from pipecat.frames.frames import (
    LLMFullResponseStartFrame,
    OutputImageRawFrame,
    TextFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.observers.base_observer import FramePushed
from pipecat.processors.frame_processor import FrameDirection

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from src.observability.latency import (  # noqa: E402
    LatencyObserver,
    percentile,
)

NS_PER_MS = 1_000_000
STAGES = (
    ("stt_ms", "STT"),
    ("llm_first_ms", "Premiere reponse LLM"),
    ("tts_ms", "TTS"),
    ("video_ms", "Video"),
    ("total_ms", "Total"),
)


def load_scenarios(path: Path | None = None) -> list[dict[str, Any]]:
    target = path or HERE / "scenarios.json"
    return json.loads(Path(target).read_text(encoding="utf-8"))


def _push(frame: Any, at_ms: float) -> FramePushed:
    return FramePushed(
        source=None,  # type: ignore[arg-type]
        destination=None,  # type: ignore[arg-type]
        frame=frame,
        direction=FrameDirection.DOWNSTREAM,
        timestamp=int(round(at_ms * NS_PER_MS)),
    )


async def run_scenario(scenarios: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rejoue les tours scriptes dans l'observateur et renvoie ses mesures."""
    observer = LatencyObserver(
        session_id="eval-latency",
        language="fr",
        persist=False,
        auto_langsmith=False,
    )
    cursor_ms = 0.0
    for index, scenario in enumerate(scenarios, start=1):
        stages = scenario["stage_ms"]
        cursor_ms += 500.0  # silence entre deux tours
        stop_ms = cursor_ms
        stt_end = stop_ms + float(stages["stt"])
        llm_end = stt_end + float(stages["llm_first"])
        tts_end = llm_end + float(stages["tts"])
        video_end = tts_end + float(stages["video"])

        await observer.on_push_frame(_push(VADUserStoppedSpeakingFrame(), stop_ms))
        await observer.on_push_frame(
            _push(
                TranscriptionFrame(
                    text=scenario.get("question", f"Question {index}"),
                    user_id="visiteur-eval",
                    timestamp="eval",
                ),
                stt_end,
            )
        )
        await observer.on_push_frame(_push(LLMFullResponseStartFrame(), stt_end))
        await observer.on_push_frame(
            _push(TextFrame(scenario.get("reply", f"Reponse {index}")), llm_end)
        )
        await observer.on_push_frame(
            _push(TTSAudioRawFrame(audio=b"\x00\x00", sample_rate=16000, num_channels=1), tts_end)
        )
        await observer.on_push_frame(
            _push(OutputImageRawFrame(image=b"\x00\x00\x00\x00", size=(2, 2), format="RGB"), video_end)
        )
        cursor_ms = video_end
        turn = observer.turns[-1]
        assert turn.turn == index

    records = [
        {**turn.to_dict(), "scenario_id": scenario["id"], "language": scenario["language"]}
        for scenario, turn in zip(scenarios, observer.turns, strict=True)
    ]
    await observer.aclose()
    return records


def summarize(records: list[dict[str, Any]]) -> dict[str, dict[str, float | int]]:
    summary: dict[str, dict[str, float | int]] = {}
    for key, _label in STAGES:
        values = [float(r[key]) for r in records if r.get(key) is not None]
        if not values:
            summary[key] = {"n": 0}
            continue
        summary[key] = {
            "n": len(values),
            "p50": round(percentile(values, 50), 2),
            "p95": round(percentile(values, 95), 2),
            "min": round(min(values), 2),
            "max": round(max(values), 2),
            "mean": round(mean(values), 2),
        }
    return summary


def markdown_table(summary: dict[str, dict[str, float | int]]) -> str:
    lines = [
        "| Etape | Tours | p50 (ms) | p95 (ms) | min (ms) | max (ms) |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for key, label in STAGES:
        item = summary[key]
        lines.append(
            f"| {label} | {item.get('n', 0)} | {item.get('p50', '-')} | "
            f"{item.get('p95', '-')} | {item.get('min', '-')} | {item.get('max', '-')} |"
        )
    return "\n".join(lines)


def write_results(
    records: list[dict[str, Any]],
    summary: dict[str, dict[str, float | int]],
    out_dir: Path,
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    columns = ["turn", "scenario_id", "language", "stt_ms", "llm_first_ms", "tts_ms", "video_ms", "total_ms"]
    with (out_dir / "turns.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for record in records:
            writer.writerow({column: record.get(column) for column in columns})
    (out_dir / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


async def measure(scenarios: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, dict[str, float | int]]]:
    records = await run_scenario(scenarios)
    return records, summarize(records)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenarios", type=Path, default=HERE / "scenarios.json")
    parser.add_argument("--out", type=Path, default=HERE / "results" / date.today().isoformat())
    args = parser.parse_args(argv)

    scenarios = load_scenarios(args.scenarios)
    records, summary = asyncio.run(measure(scenarios))
    write_results(records, summary, args.out)
    print(markdown_table(summary))
    print(f"\nResultats ecrits dans {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
