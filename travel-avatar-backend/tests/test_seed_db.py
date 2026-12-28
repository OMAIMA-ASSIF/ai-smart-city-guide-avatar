"""Tests du script scripts/seed_db.py (utilisateur et itineraires de demonstration)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from src.config import config
from src.db import repositories as repo
from src.db.models import Itinerary, User
from src.db.session import Base
from src.planner import build_planner
from src.planner.models import Preferences
from src.security.passwords import verify_password

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "seed_db.py"


def _load_seed_module():
    spec = importlib.util.spec_from_file_location("seed_db_script", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[spec.name] = module  # requis par dataclasses + annotations differees
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def seed():
    return _load_seed_module()


@pytest.fixture(scope="module")
def planner():
    return build_planner(config)


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    session = Session()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def test_default_constants_match_demo_kit(seed):
    assert seed.DEFAULT_EMAIL == "demo@morocco.travel"
    assert seed.DEFAULT_PASSWORD == "demo1234"
    assert len(seed.DEMO_ITINERARIES) == 2
    assert [item.preferences["city_ids"] for item in seed.DEMO_ITINERARIES] == [["marrakech"], ["fes"]]
    assert [item.preferences["days"] for item in seed.DEMO_ITINERARIES] == [1, 2]
    # Chaque jeu de preferences doit rester valide vis-a-vis du contrat gele.
    for item in seed.DEMO_ITINERARIES:
        prefs = Preferences.model_validate(item.preferences)
        assert prefs.city_ids and prefs.language == "fr"


def test_first_run_creates_user_then_two_itineraries(seed, db, planner):
    report = seed.seed_database(db, planner=planner)

    assert report.user_created is True
    assert report.password_updated is False
    assert report.itinerary_titles_added == [item.title for item in seed.DEMO_ITINERARIES]
    assert report.itinerary_titles_existing == []

    user = repo.get_user_by_email(db, seed.DEFAULT_EMAIL)
    assert user is not None and user.id == report.user_id
    assert user.email == seed.DEFAULT_EMAIL
    assert user.name == seed.DEFAULT_NAME
    assert user.language == seed.DEFAULT_LANGUAGE
    assert user.password_hash != seed.DEFAULT_PASSWORD
    assert verify_password(seed.DEFAULT_PASSWORD, user.password_hash)

    itineraries = repo.list_itineraries(db, user.id)
    assert len(itineraries) == 2
    by_title = {item["title"]: item for item in itineraries}
    assert set(by_title) == {item.title for item in seed.DEMO_ITINERARIES}

    marrakech = by_title["Marrakech historique et palais (1 jour)"]
    assert marrakech["preferences"]["city_ids"] == ["marrakech"]
    assert marrakech["itinerary"]["days"][0]["city_id"] == "marrakech"
    assert len(marrakech["itinerary"]["days"]) == 1
    assert marrakech["itinerary"]["days"][0]["steps"]
    assert "constraints_report" not in marrakech["itinerary"]

    fes = by_title["Fes, medina et savoirs (2 jours)"]
    assert fes["preferences"]["city_ids"] == ["fes"]
    assert [day["day"] for day in fes["itinerary"]["days"]] == [0, 1]
    assert all(day["city_id"] == "fes" for day in fes["itinerary"]["days"])
    assert all(day["steps"] for day in fes["itinerary"]["days"])
    assert fes["itinerary"]["warnings"] == []


def test_second_run_is_idempotent(seed, db, planner):
    first = seed.seed_database(db, planner=planner)
    count_before = db.query(Itinerary).count()
    users_before = db.query(User).count()

    second = seed.seed_database(db, planner=planner)

    assert second.user_id == first.user_id
    assert second.user_created is False
    assert second.password_updated is False
    assert second.itinerary_titles_added == []
    assert sorted(second.itinerary_titles_existing) == sorted(item.title for item in seed.DEMO_ITINERARIES)
    assert db.query(Itinerary).count() == count_before == 2
    assert db.query(User).count() == users_before == 1


def test_email_is_normalized_and_existing_account_is_reused(seed, db, planner):
    report = seed.seed_database(db, email="  DEMO@Morocco.Travel ", planner=planner)

    user = repo.get_user_by_email(db, "demo@morocco.travel")
    assert user is not None and user.id == report.user_id
    assert user.email == "demo@morocco.travel"
    assert seed.seed_database(db, email="demo@morocco.travel", planner=planner).user_created is False


def test_rerun_updates_password_and_profile_without_duplicating_itineraries(seed, db, planner):
    first = seed.seed_database(db, planner=planner)

    second = seed.seed_database(
        db,
        email=seed.DEFAULT_EMAIL,
        password="nouveau-mdp-2026",
        name="Guide Demo",
        language="en",
        planner=planner,
    )

    assert second.user_id == first.user_id
    assert second.user_created is False
    assert second.password_updated is True
    assert second.itinerary_titles_added == []
    assert db.query(Itinerary).count() == 2

    user = repo.get_user_by_email(db, seed.DEFAULT_EMAIL)
    assert user.name == "Guide Demo" and user.language == "en"
    assert verify_password("nouveau-mdp-2026", user.password_hash)
    assert not verify_password(seed.DEFAULT_PASSWORD, user.password_hash)


def test_existing_account_with_same_password_is_not_rewritten(seed, db, planner):
    seed.seed_database(db, planner=planner)
    again = seed.seed_database(db, planner=planner)
    assert again.password_updated is False


def test_invalid_email_or_password_is_rejected(seed, db, planner):
    with pytest.raises(ValueError, match="Email"):
        seed.seed_database(db, email="pas-un-email", planner=planner)
    with pytest.raises(ValueError, match="mot de passe"):
        seed.seed_database(db, password="court", planner=planner)
    with pytest.raises(ValueError, match="mot de passe"):
        seed.seed_database(db, password="x" * 73, planner=planner)
    assert db.query(User).count() == 0
    assert db.query(Itinerary).count() == 0


def test_parser_defaults_and_overrides(seed, monkeypatch):
    for key in ("DEMO_EMAIL", "DEMO_PASSWORD", "DEMO_NAME", "DEMO_LANGUAGE"):
        monkeypatch.delenv(key, raising=False)

    defaults = seed.build_parser().parse_args([])
    assert defaults.email == seed.DEFAULT_EMAIL
    assert defaults.password == seed.DEFAULT_PASSWORD
    assert defaults.name == seed.DEFAULT_NAME
    assert defaults.language == seed.DEFAULT_LANGUAGE
    assert defaults.database_url is None

    custom = seed.build_parser().parse_args(
        [
            "--email",
            "autre@example.com",
            "--password",
            "motdepasse123",
            "--name",
            "Autre",
            "--language",
            "ar",
            "--database-url",
            "sqlite:///demo.db",
        ]
    )
    assert custom.email == "autre@example.com"
    assert custom.password == "motdepasse123"
    assert custom.name == "Autre"
    assert custom.language == "ar"
    assert custom.database_url == "sqlite:///demo.db"


def test_prepare_offline_config_fills_missing_keys_only(seed, monkeypatch):
    for key in seed.OFFLINE_KEY_DEFAULTS:
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("GROQ_API_KEY", "vraie-cle-locale")

    seed.prepare_offline_config()

    assert seed.OFFLINE_KEY_DEFAULTS["GROQ_API_KEY"] == "seed-offline"
    for key in seed.OFFLINE_KEY_DEFAULTS:
        assert seed.os.getenv(key)
    assert seed.os.getenv("GROQ_API_KEY") == "vraie-cle-locale"
