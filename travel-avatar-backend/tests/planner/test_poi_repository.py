from scripts.validate_pois import validate
from src.pipeline.messages import Accessibility


def test_catalog_cross_references_and_search():
    repo = validate()
    assert repo.by_id("jemaa-el-fna").landmark_id == "jemaa-el-fnaa"
    assert all(poi.city_id == "fes" for poi in repo.by_city("fes"))
    matches = repo.filter(["nature"], Accessibility())
    assert matches and all("nature" in poi.tags for poi in matches)


def test_strict_accessibility_requires_positive_evidence():
    repo = validate()
    known = repo.by_id("koutoubia")
    known.accessibility.step_free = True
    matches = repo.filter([], Accessibility(step_free_only=True))
    assert known in matches
    assert all(poi.accessibility.step_free is True for poi in matches)
