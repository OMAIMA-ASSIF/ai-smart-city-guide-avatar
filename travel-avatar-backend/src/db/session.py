from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from ..config import config


class Base(DeclarativeBase):
    pass


def _engine_kwargs(url: str) -> dict:
    if url.startswith("sqlite"):
        return {"connect_args": {"check_same_thread": False}}
    return {}


engine = create_engine(
    config.DATABASE_URL,
    pool_pre_ping=True,
    **_engine_kwargs(config.DATABASE_URL),
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def init_db() -> None:
    """Cree les tables manquantes (SQLite/PostgreSQL)."""
    from . import models  # noqa: F401  (enregistre les modeles aupres de Base)

    Base.metadata.create_all(bind=engine)
