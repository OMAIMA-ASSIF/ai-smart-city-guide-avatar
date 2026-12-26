"""Memoire de conversation persistante pour LangGraph (SQLite).

Remplace InMemorySaver : les checkpoints sont stockes dans un fichier SQLite
(`data/checkpoints.sqlite` par defaut, surcharge par CHECKPOINT_DB) et
retrouves apres un redemarrage ou une reconnexion.

    async with get_checkpointer() as checkpointer:
        graph = create_workflow_graph(language, checkpointer=checkpointer)
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from src.config import config


def checkpoint_path(cfg=None) -> Path:
    """Chemin du fichier de checkpoints."""
    override = os.getenv("CHECKPOINT_DB")
    if override:
        return Path(override)
    return Path(getattr(cfg or config, "DATA_DIR")) / "checkpoints.sqlite"


@asynccontextmanager
async def get_checkpointer(path: Path | str | None = None, cfg=None) -> AsyncIterator[AsyncSqliteSaver]:
    """Ouvre la memoire persistante et ferme proprement la connexion a la sortie."""
    target = Path(path) if path is not None else checkpoint_path(cfg)
    if str(target) != ":memory:":
        target.parent.mkdir(parents=True, exist_ok=True)
    async with AsyncSqliteSaver.from_conn_string(str(target)) as saver:
        await saver.setup()
        yield saver
