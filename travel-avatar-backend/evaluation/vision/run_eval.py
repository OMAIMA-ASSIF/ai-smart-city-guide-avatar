#!/usr/bin/env python
"""Evaluation de la reconnaissance de lieux sur data/landmarks/eval/ (voir evaluation/vision/README.md).

Usage (depuis travel-avatar-backend/) :
    python evaluation/vision/run_eval.py                      # mesures seules
    python evaluation/vision/run_eval.py --write-thresholds   # ecrit aussi data/landmarks/thresholds.json

Ecrit dans evaluation/vision/results/<date>/ : summary.json, per_place.csv, confusion.csv, predictions.csv,
risk_coverage.csv (et risk_coverage.png si matplotlib est installe).
"""

import argparse
import csv
import hashlib
import json
import sys
import time
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from src.vision import build_recognizer  # noqa: E402
from src.vision.abstention import CalibrationPolicy, calibrate, decide, save_thresholds  # noqa: E402
from src.vision.registry import LANDMARKS_DIR  # noqa: E402


def auroc(pos: np.ndarray, neg: np.ndarray) -> float:
    """Probabilite qu'un score de `pos` depasse un score de `neg` (1.0 = separation parfaite)."""
    allv = np.concatenate([pos, neg])
    ranks = allv.argsort().argsort() + 1
    return float((ranks[: len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def compute_rankings(recognizer, rows: list[dict]) -> list[list[tuple[str, float]]]:
    out = []
    for i in range(0, len(rows), 16):
        images = []
        for r in rows[i:i + 16]:
            with Image.open(LANDMARKS_DIR / "eval" / r["path"]) as im:
                images.append(im.convert("RGB"))
        for v in recognizer.embedder.embed_images(images):
            out.append(recognizer.rank(v))
    return out


def status_table(rankings, rows, thresholds) -> dict:
    """Repartition des statuts avec des seuils donnes, pour les photos connues et inconnues."""
    known, unknown = Counter(), Counter()
    rec_ok = unc_top3 = 0
    for rk, r in zip(rankings, rows):
        status = decide(rk[:5], thresholds)
        if r["split"] == "in_domain":
            known[status] += 1
            if status == "recognized":
                rec_ok += rk[0][0] == r["label"]
            if status == "uncertain":
                unc_top3 += r["label"] in [p for p, _ in rk[:3]]
        else:
            unknown[status] += 1
    nk, nu = sum(known.values()), sum(unknown.values())
    return {
        "known_photos": nk,
        "recognized": known["recognized"] / nk, "uncertain": known["uncertain"] / nk,
        "unknown": known["unknown"] / nk,
        "precision_of_recognized": rec_ok / known["recognized"] if known["recognized"] else None,
        "uncertain_with_true_place_in_top3": unc_top3 / known["uncertain"] if known["uncertain"] else None,
        "unknown_photos": nu,
        "unknown_photos_recognized": unknown["recognized"] / nu, "unknown_photos_uncertain": unknown["uncertain"] / nu,
        "unknown_photos_rejected": unknown["unknown"] / nu,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--results-dir", default=None, help="defaut : evaluation/vision/results/<date>")
    ap.add_argument("--write-thresholds", action="store_true", help="ecrit data/landmarks/thresholds.json")
    args = ap.parse_args()

    out_dir = Path(args.results_dir) if args.results_dir else ROOT / "evaluation" / "vision" / "results" / date.today().isoformat()
    out_dir.mkdir(parents=True, exist_ok=True)

    recognizer = build_recognizer()
    with (LANDMARKS_DIR / "eval" / "labels.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    print(f"{len(rows)} photos ({sum(r['split'] == 'in_domain' for r in rows)} de lieux connus, "
          f"{sum(r['split'] != 'in_domain' for r in rows)} hors liste) ; poids du texte : {recognizer.text_weight}")
    t0 = time.time()
    rankings = compute_rankings(recognizer, rows)
    print(f"scores calcules en {time.time() - t0:.0f} s")

    ids = recognizer.place_ids
    known = np.array([r["split"] == "in_domain" for r in rows])
    s1 = np.array([rk[0][1] for rk in rankings])
    s2 = np.array([rk[1][1] for rk in rankings])
    correct = np.array([rk[0][0] == r["label"] for rk, r in zip(rankings, rows)]) & known

    # ---- classement ------------------------------------------------------------------------------------
    def topk(k):
        return float(np.mean([r["label"] in [p for p, _ in rk[:k]] for rk, r in zip(rankings, rows) if r["split"] == "in_domain"]))
    ranking_metrics = {"top1": topk(1), "top3": topk(3), "top5": topk(5)}

    per_place = defaultdict(lambda: [0, 0, 0, 0])
    for rk, r in zip(rankings, rows):
        if r["split"] != "in_domain":
            continue
        p = per_place[r["label"]]
        p[0] += 1
        p[1] += rk[0][0] == r["label"]
        p[2] += r["label"] in [x for x, _ in rk[:3]]
        p[3] += r["label"] in [x for x, _ in rk[:5]]
    with (out_dir / "per_place.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["place", "photos", "top1", "top3", "top5"])
        for lid in sorted(per_place, key=lambda k: per_place[k][1] / per_place[k][0]):
            n, a, b, c = per_place[lid]
            w.writerow([lid, n, f"{a / n:.3f}", f"{b / n:.3f}", f"{c / n:.3f}"])

    confusion = Counter((r["label"], rk[0][0]) for rk, r in zip(rankings, rows) if r["split"] == "in_domain")
    with (out_dir / "confusion.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["true \\ predicted"] + ids)
        for t in ids:
            w.writerow([t] + [confusion.get((t, p), 0) for p in ids])
    top_confusions = [(a, b, n) for (a, b), n in confusion.most_common() if a != b][:10]

    # ---- inconnu : separation et courbe couverture / risque --------------------------------------------
    detection_auroc = auroc(s1[known], s1[~known])
    curve = []
    for t in np.unique(np.round(np.quantile(s1[known], np.linspace(0, 0.99, 100)), 4)):
        acc = known & (s1 >= t)
        curve.append((float(t), acc.sum() / known.sum(), (acc & correct).sum() / max(acc.sum(), 1),
                      float((~known & (s1 >= t)).sum() / (~known).sum())))
    with (out_dir / "risk_coverage.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["score_threshold", "known_photos_accepted", "precision_of_accepted", "unknown_photos_accepted"])
        for t, c, p, u in curve:
            w.writerow([f"{t:.4f}", f"{c:.3f}", f"{p:.3f}", f"{u:.3f}"])
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(6, 4))
        ax.plot([c for _, c, _, _ in curve], [p for _, _, p, _ in curve], label="precision des photos acceptees")
        ax.plot([c for _, c, _, _ in curve], [u for _, _, _, u in curve], label="photos inconnues acceptees")
        ax.set_xlabel("part des photos connues acceptees (couverture)")
        ax.set_ylabel("part")
        ax.legend()
        ax.grid(alpha=0.3)
        fig.tight_layout()
        fig.savefig(out_dir / "risk_coverage.png", dpi=120)
        plt.close(fig)
    except ImportError:
        pass

    # ---- seuils : verification sur deux moities, puis calibration finale ------------------------------
    policy = CalibrationPolicy()
    half = np.array([int(hashlib.md5(r["path"].encode()).hexdigest(), 16) % 2 == 0 for r in rows])
    th_half, _ = calibrate(s1[half], s2[half], correct[half], known[half], policy)
    held_rows = [r for r, h in zip(rows, half) if not h]
    held_rank = [rk for rk, h in zip(rankings, half) if not h]
    held_out = status_table(held_rank, held_rows, th_half)
    th_final, calib_info = calibrate(s1, s2, correct, known, policy)
    in_sample = status_table(rankings, rows, th_final)

    if args.write_thresholds:
        path = save_thresholds(th_final, calibrated_on="data/landmarks/eval/labels.csv",
                               known_photos=calib_info["known_photos"], unknown_photos=calib_info["unknown_photos"],
                               text_weight=recognizer.text_weight, policy=calib_info["policy"])
        print(f"seuils ecrits dans {path}")

    # ---- predictions et latence ------------------------------------------------------------------------
    with (out_dir / "predictions.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["path", "label", "split", "pred1", "score1", "pred2", "score2", "status"])
        for rk, r in zip(rankings, rows):
            w.writerow([r["path"], r["label"], r["split"], rk[0][0], f"{rk[0][1]:.4f}", rk[1][0], f"{rk[1][1]:.4f}",
                        decide(rk[:5], th_final)])
    sample = rows[:: max(1, len(rows) // 30)][:30]
    blobs = [(LANDMARKS_DIR / "eval" / r["path"]).read_bytes() for r in sample]
    recognizer.identify(blobs[0])  # echauffement
    times = []
    for b in blobs:
        t = time.perf_counter()
        recognizer.identify(b)
        times.append((time.perf_counter() - t) * 1000)

    summary = {
        "date": date.today().isoformat(), "photos": len(rows), "text_weight": recognizer.text_weight,
        "ranking": ranking_metrics, "known_vs_unknown_auroc": detection_auroc, "top_confusions": top_confusions,
        "held_out_half": {"thresholds": th_half.model_dump(), **held_out},
        "final_thresholds": th_final.model_dump(), "in_sample_with_final_thresholds": in_sample,
        "calibration": calib_info, "latency_ms": {"p50": float(np.percentile(times, 50)), "p95": float(np.percentile(times, 95)),
                                                  "photos_timed": len(times)},
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # ---- affichage -------------------------------------------------------------------------------------
    print(f"\nCLASSEMENT ({int(known.sum())} photos de lieux connus) : top-1 {pct(ranking_metrics['top1'])} | "
          f"top-3 {pct(ranking_metrics['top3'])} | top-5 {pct(ranking_metrics['top5'])}")
    worst = sorted(per_place, key=lambda k: per_place[k][1] / per_place[k][0])[:5]
    print("lieux les moins bien reconnus : " + ", ".join(f"{k} {per_place[k][1]}/{per_place[k][0]}" for k in worst))
    print("confusions frequentes : " + "; ".join(f"{a}->{b} x{n}" for a, b, n in top_confusions[:5]))
    print(f"separation connu / inconnu (AUROC) : {detection_auroc:.3f}")

    def show(title, th, t):
        print(f"\n{title} (hi={th.hi}, lo={th.lo}, margin={th.margin})")
        print(f"  photos connues   : reconnues {pct(t['recognized'])} (precision {pct(t['precision_of_recognized']) if t['precision_of_recognized'] is not None else '-'})"
              f" | incertaines {pct(t['uncertain'])} (bon lieu dans le top-3 : "
              f"{pct(t['uncertain_with_true_place_in_top3']) if t['uncertain_with_true_place_in_top3'] is not None else '-'}) | inconnues {pct(t['unknown'])}")
        print(f"  photos hors liste: reconnues a tort {pct(t['unknown_photos_recognized'])} | incertaines "
              f"{pct(t['unknown_photos_uncertain'])} | rejetees {pct(t['unknown_photos_rejected'])}")
    show("MOITIE NON UTILISEE POUR CHOISIR LES SEUILS", th_half, held_out)
    show("SEUILS FINAUX sur toutes les photos (mesure optimiste : les memes photos ont servi a les choisir)",
         th_final, in_sample)
    print(f"\nlatence d'une reconnaissance complete : p50 {summary['latency_ms']['p50']:.0f} ms, "
          f"p95 {summary['latency_ms']['p95']:.0f} ms (CPU)")
    print(f"resultats dans {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
