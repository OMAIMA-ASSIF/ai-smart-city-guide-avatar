import numpy as np
import pytest

from src.vision.abstention import CalibrationPolicy, calibrate, decide, load_thresholds, save_thresholds
from src.vision.schemas import Thresholds

TH = Thresholds(hi=0.80, lo=0.50, margin=0.05)


def test_unknown_below_lo():
    assert decide([("a", 0.45), ("b", 0.30)], TH) == "unknown"


def test_recognized_when_high_and_clear_lead():
    assert decide([("a", 0.90), ("b", 0.60)], TH) == "recognized"


def test_uncertain_when_high_but_second_is_too_close():
    assert decide([("a", 0.90), ("b", 0.88)], TH) == "uncertain"


def test_uncertain_between_lo_and_hi():
    assert decide([("a", 0.70), ("b", 0.40)], TH) == "uncertain"


def test_thresholds_are_inclusive_and_single_candidate_is_enough():
    assert decide([("a", 0.80)], TH) == "recognized"
    assert decide([("a", 0.50), ("b", 0.0)], TH) == "uncertain"


def test_empty_ranking_is_unknown():
    assert decide([], TH) == "unknown"


def test_invalid_thresholds_are_rejected():
    with pytest.raises(ValueError):
        Thresholds(hi=0.4, lo=0.6, margin=0.0)
    with pytest.raises(ValueError):
        Thresholds(hi=0.6, lo=0.4, margin=-0.1)


def _synthetic():
    rng = np.random.default_rng(0)
    good = rng.uniform(0.60, 0.90, 60)   # bien reconnues
    bad = rng.uniform(0.30, 0.55, 40)    # mal reconnues
    other = rng.uniform(0.10, 0.35, 30)  # photos hors liste
    top1 = np.concatenate([good, bad, other])
    top2 = top1 - 0.10
    correct = np.concatenate([np.ones(60, bool), np.zeros(70, bool)])
    known = np.concatenate([np.ones(100, bool), np.zeros(30, bool)])
    return top1, top2, correct, known


def test_calibrate_respects_the_policy():
    top1, top2, correct, known = _synthetic()
    thresholds, info = calibrate(top1, top2, correct, known)
    assert info["policy_reached"] and thresholds.lo <= thresholds.hi
    rec = known & (top1 >= thresholds.hi) & (top1 - top2 >= thresholds.margin)
    assert rec.sum() > 0
    assert (rec & correct).sum() / rec.sum() >= 0.90
    assert (~known & (top1 >= thresholds.hi)).sum() == 0
    assert (known & (top1 < thresholds.lo)).sum() / known.sum() <= 0.12


def test_calibrate_is_stricter_with_a_stricter_policy():
    top1, top2, correct, known = _synthetic()
    loose, _ = calibrate(top1, top2, correct, known, CalibrationPolicy(min_precision=0.70))
    strict, _ = calibrate(top1, top2, correct, known, CalibrationPolicy(min_precision=0.99))
    assert strict.hi >= loose.hi


def test_calibrate_when_nothing_is_ever_right_never_recognizes():
    top1, top2, _, known = _synthetic()
    thresholds, info = calibrate(top1, top2, np.zeros_like(known), known)
    assert not info["policy_reached"]
    assert (known & (top1 >= thresholds.hi)).sum() == 0


def test_calibrate_needs_known_photos():
    with pytest.raises(ValueError):
        calibrate(np.array([0.5]), np.array([0.4]), np.array([False]), np.array([False]))


def test_thresholds_file_roundtrip(tmp_path):
    path = save_thresholds(TH, tmp_path / "t.json", calibrated_on="test")
    loaded = load_thresholds(path)
    assert loaded == TH
    assert '"calibrated_on": "test"' in path.read_text(encoding="utf-8")


def test_missing_thresholds_file_returns_none(tmp_path):
    assert load_thresholds(tmp_path / "absent.json") is None
