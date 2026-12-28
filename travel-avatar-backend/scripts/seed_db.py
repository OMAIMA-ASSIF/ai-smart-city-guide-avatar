"""Cree l'utilisateur et les itineraires de demonstration dans la base SQLite.

Exemples (depuis travel-avatar-backend/) :
    python scripts/seed_db.py
    python scripts/seed_db.py --email demo@morocco.travel --password demo1234

Le script est idempotent : relance-le sans creer de doublon. Les identifiants
par defaut sont ceux attendus par scripts/demo_check.py et docs/DEMO.md.
"""

from __future__ import annotations

import argparse
import os
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

DEFAULT_EMAIL = "demo@morocco.travel"
DEFAULT_PASSWORD = "demo1234"
DEFAULT_NAME = "Visiteur Demo"
DEFAULT_LANGUAGE = "fr"

# Date de reference fixe (mardi 29 decembre 2026) pour un resultat deterministe.
SEED_DATE = date(2026, 12, 29)

OFFLINE_KEY_DEFAULTS = {
    "GROQ_API_KEY": "seed-offline",
    "CARTESIA_API_KEY": "seed-offline",
    "TAVUS_API_KEY": "seed-offline",
    "SERPER_API_KEY": "seed-offline",
    "GOOGLE_MAPS_API_KEY": "seed-offline",
}


@dataclass(frozen=True)
class DemoItinerary:
    title: str
    preferences: dict[str, Any]
    start_date: date = SEED_DATE


DEMO_ITINERARIES: tuple[DemoItinerary, ...] = (
    DemoItinerary(
        title="Marrakech historique et palais (1 jour)",
        preferences={
            "city_ids": ["marrakech"],
            "days": 1,
            "hours_per_day": 6,
            "start_time": "09:00",
            "interests": ["history", "architecture"],
            "accessibility": {
                "step_free_only": False,
                "max_walk_km_per_day": 5,
                "rest_breaks": True,
            },
            "pace": "normal",
            "transport": "walk",
            "must_see": [],
            "exclude": [],
            "start_point": None,
            "language": "fr",
        },
    ),
    DemoItinerary(
        title="Fes, medina et savoirs (2 jours)",
        preferences={
            "city_ids": ["fes"],
            "days": 2,
            # 3 h/jour repartit les visites sur les deux jours (pas de journee vide).
            "hours_per_day": 3,
            "start_time": "09:00",
            "interests": ["history", "crafts", "architecture"],
            "accessibility": {
                "step_free_only": False,
                "max_walk_km_per_day": 5,
                "rest_breaks": True,
            },
            "pace": "normal",
            "transport": "walk",
            "must_see": [],
            "exclude": [],
            "start_point": None,
            "language": "fr",
        },
    ),
)


@dataclass
class SeedReport:
    user_id: int
    user_created: bool
    password_updated: bool
    itinerary_titles_added: list[str] = field(default_factory=list)
    itinerary_titles_existing: list[str] = field(default_factory=list)


def prepare_offline_config() -> None:
    """Permet d'importer src.config sans cles API pour un script qui ne fait que du SQLite.

    Les variables sont posees dans le processus courant uniquement, jamais ecrites dans .env.
    """
    for key, fallback in OFFLINE_KEY_DEFAULTS.items():
        if not os.getenv(key):
            os.environ[key] = fallback


def seed_database(
    db,
    *,
    email: str = DEFAULT_EMAIL,
    password: str = DEFAULT_PASSWORD,
    name: str = DEFAULT_NAME,
    language: str = DEFAULT_LANGUAGE,
    planner=None,
) -> SeedReport:
    """Cree ou met a jour l'utilisateur de demo et ses itineraires, sans doublon."""
    prepare_offline_config()

    from src.config import config
    from src.db import repositories as repo
    from src.planner import build_planner
    from src.planner.models import Preferences
    from src.security.passwords import hash_password, verify_password

    if planner is None:
        planner = build_planner(config)

    cleaned_email = email.strip().lower()
    cleaned_name = name.strip()
    if not cleaned_email or "@" not in cleaned_email:
        raise ValueError("Email de demonstration invalide")
    if len(password) < 8 or len(password.encode("utf-8")) > 72:
        raise ValueError("Le mot de passe de demonstration doit faire entre 8 et 72 octets")

    user = repo.get_user_by_email(db, cleaned_email)
    created = user is None
    password_updated = False
    if user is None:
        user = repo.create_user(
            db,
            name=cleaned_name,
            email=cleaned_email,
            password_hash=hash_password(password),
            language=language,
        )
    else:
        changed = False
        if not verify_password(password, user.password_hash):
            user.password_hash = hash_password(password)
            password_updated = True
            changed = True
        if user.name != cleaned_name:
            user.name = cleaned_name
            changed = True
        if user.language != language:
            user.language = language
            changed = True
        if changed:
            db.add(user)
            db.commit()
            db.refresh(user)

    existing_titles = {item["title"] for item in repo.list_itineraries(db, user.id)}
    added: list[str] = []
    existing: list[str] = []
    for demo in DEMO_ITINERARIES:
        if demo.title in existing_titles:
            existing.append(demo.title)
            continue
        prefs = Preferences.model_validate(demo.preferences)
        itinerary = planner.plan(prefs, start_date=demo.start_date).model_dump(
            mode="json", exclude={"constraints_report"}
        )
        repo.create_itinerary(
            db,
            user_id=user.id,
            title=demo.title,
            preferences=prefs.model_dump(mode="json"),
            itinerary=itinerary,
        )
        added.append(demo.title)

    return SeedReport(
        user_id=user.id,
        user_created=created,
        password_updated=password_updated,
        itinerary_titles_added=added,
        itinerary_titles_existing=existing,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Cree l'utilisateur et les itineraires de demonstration.")
    parser.add_argument("--email", default=os.getenv("DEMO_EMAIL", DEFAULT_EMAIL))
    parser.add_argument("--password", default=os.getenv("DEMO_PASSWORD", DEFAULT_PASSWORD))
    parser.add_argument("--name", default=os.getenv("DEMO_NAME", DEFAULT_NAME))
    parser.add_argument("--language", default=os.getenv("DEMO_LANGUAGE", DEFAULT_LANGUAGE))
    parser.add_argument(
        "--database-url",
        default=None,
        help="URL SQLAlchemy a utiliser pour cette execution (sinon DATABASE_URL ou data/app.db).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.database_url:
        os.environ["DATABASE_URL"] = args.database_url
    prepare_offline_config()

    from src.db.session import SessionLocal, init_db

    init_db()
    db = SessionLocal()
    try:
        report = seed_database(
            db,
            email=args.email,
            password=args.password,
            name=args.name,
            language=args.language,
        )
    finally:
        db.close()

    user_state = "cree" if report.user_created else "existant"
    password_state = " (mot de passe reinitialise)" if report.password_updated else ""
    print(f"Utilisateur de demonstration : {args.email} [{user_state}]{password_state}")
    for title in report.itinerary_titles_added:
        print(f"  + itineraire ajoute    : {title}")
    for title in report.itinerary_titles_existing:
        print(f"  = itineraire deja present : {title}")
    total = len(report.itinerary_titles_added) + len(report.itinerary_titles_existing)
    print(f"OK : {total} itineraire(s) de demonstration disponibles.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
