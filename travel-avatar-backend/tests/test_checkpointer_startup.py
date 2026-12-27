"""Regression test for backend startup checkpointer initialization (M5/M4 coordination)."""

from __future__ import annotations

import inspect
from pathlib import Path
from types import SimpleNamespace

import pytest

from src.db.checkpointer import get_checkpointer


def test_get_checkpointer_accepts_cfg_not_config():
    params = inspect.signature(get_checkpointer).parameters
    assert "cfg" in params
    assert "config" not in params


def test_main_passes_cfg_keyword_to_get_checkpointer():
    main_source = (Path(__file__).resolve().parents[1] / "src" / "main.py").read_text(encoding="utf-8")
    assert "get_checkpointer(config=config)" not in main_source
    assert "get_checkpointer(cfg=config)" in main_source


@pytest.mark.asyncio
async def test_get_checkpointer_opens_sqlite_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("CHECKPOINT_DB", raising=False)
    fake_cfg = SimpleNamespace(DATA_DIR=tmp_path)
    async with get_checkpointer(cfg=fake_cfg) as checkpointer:
        assert checkpointer is not None
    assert (tmp_path / "checkpoints.sqlite").exists()
