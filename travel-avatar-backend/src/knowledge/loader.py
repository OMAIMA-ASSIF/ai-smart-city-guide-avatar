from pathlib import Path

import yaml

from .schemas import Document

REQUIRED = ("id", "title", "lang", "source_url", "license")


def load_document(path: Path) -> Document:
    raw = Path(path).read_text(encoding="utf-8").lstrip("\ufeff")
    parts = raw.split("---", 2)
    if len(parts) < 3:
        raise ValueError(f"{path}: en-tête YAML absent")
    meta = yaml.safe_load(parts[1]) or {}
    for key in REQUIRED:
        if not meta.get(key):
            raise ValueError(f"{path}: champ obligatoire manquant : {key}")
    meta["retrieved_at"] = str(meta.get("retrieved_at", ""))
    meta["tags"] = meta.get("tags") or []
    return Document(**meta, text=parts[2].strip())


def load_corpus(root: Path) -> list[Document]:
    return [load_document(p) for p in sorted(Path(root).rglob("*.md"))]
