"""Decision "reconnu / incertain / inconnu" a partir des scores, et calibration des seuils.

Regles (voir docs/CONTRACTS.md, section 4) :
  - unknown    : score du 1er lieu < lo
  - recognized : score du 1er lieu >= hi ET ecart avec le 2e lieu >= margin
  - uncertain  : sinon (on propose les 3 premiers lieux a l'utilisateur)
"""

import itertools
import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Sequence

import numpy as np

from .registry import LANDMARKS_DIR
from .schemas import Status, Thresholds

DEFAULT_THRESHOLDS_FILE = LANDMARKS_DIR / "thresholds.json"


def decide(top_k: Sequence[tuple[str, float]], thresholds: Thresholds) -> Status:
    """top_k : [(identifiant, score)] du meilleur au moins bon."""
    if not top_k:
        return "unknown"
    s1 = top_k[0][1]
    s2 = top_k[1][1] if len(top_k) > 1 else float("-inf")
    if s1 < thresholds.lo:
        return "unknown"
    if s1 >= thresholds.hi and (s1 - s2) >= thresholds.margin:
        return "recognized"
    return "uncertain"


# ---------------------------------------------------------------------- calibration
@dataclass(frozen=True)
class CalibrationPolicy:
    """Politique "moderement stricte" : on prefere demander une precision qu'annoncer un mauvais lieu."""

    min_precision: float = 0.90           # parmi les photos "recognized", part de bonnes reponses
    max_unknown_recognized: float = 0.05  # part des photos inconnues classees "recognized" (a eviter)
    max_known_rejected: float = 0.12      # part des photos connues classees "unknown" (a limiter)


def calibrate(top1: np.ndarray, top2: np.ndarray, correct: np.ndarray, known: np.ndarray,
              policy: CalibrationPolicy = CalibrationPolicy()) -> tuple[Thresholds, dict]:
    """Choisit hi, margin et lo.

    top1, top2 : scores du 1er et du 2e lieu pour chaque photo
    correct    : le 1er lieu est le bon (sans objet pour les photos inconnues)
    known      : la photo montre un lieu de la liste (sinon : photo hors liste)
    hi/margin maximisent la part de photos connues "recognized" sous les contraintes de la politique ;
    lo rejette au plus `max_known_rejected` des photos connues.
    """
    top1, top2 = np.asarray(top1, float), np.asarray(top2, float)
    correct, known = np.asarray(correct, bool), np.asarray(known, bool)
    k, u = known, ~known
    if k.sum() == 0:
        raise ValueError("calibration impossible : aucune photo de lieu connu")

    best = None
    for hi, margin in itertools.product(np.unique(np.round(np.quantile(top1[k], np.linspace(0.30, 0.995, 80)), 4)),
                                        (0.0, 0.01, 0.02, 0.03, 0.05, 0.08)):
        rec = k & (top1 >= hi) & (top1 - top2 >= margin)
        if rec.sum() < 5:
            continue
        precision = (rec & correct).sum() / rec.sum()
        unknown_rec = (u & (top1 >= hi) & (top1 - top2 >= margin)).sum() / u.sum() if u.any() else 0.0
        if precision >= policy.min_precision and unknown_rec <= policy.max_unknown_recognized:
            coverage = rec.sum() / k.sum()
            if best is None or coverage > best[0]:
                best = (coverage, float(hi), float(margin))
    reached = best is not None
    if not reached:  # politique inatteignable avec ces donnees : on ne reconnait plus rien avec certitude
        best = (0.0, float(top1[k].max()) + 1e-4, 0.0)
    _, hi, margin = best

    lo = float(top1[k].min())
    for c in np.quantile(top1[k], np.linspace(0.0, 0.5, 101)):
        if (k & (top1 < c)).sum() / k.sum() <= policy.max_known_rejected:
            lo = float(c)
    lo = min(lo, hi)

    thresholds = Thresholds(hi=round(hi, 4), lo=round(lo, 4), margin=round(margin, 4))
    return thresholds, {"policy_reached": reached, "known_photos": int(k.sum()), "unknown_photos": int(u.sum()),
                        "policy": policy.__dict__}


# ---------------------------------------------------------------------- fichier thresholds.json
def save_thresholds(thresholds: Thresholds, path: Path | str = DEFAULT_THRESHOLDS_FILE, **metadata) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {**thresholds.model_dump(), "date": date.today().isoformat(), **metadata}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return path


def load_thresholds(path: Path | str = DEFAULT_THRESHOLDS_FILE) -> Thresholds | None:
    path = Path(path)
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return Thresholds(hi=data["hi"], lo=data["lo"], margin=data["margin"])
