"""Le script de construction doit accepter la commande exacte de scripts/entrypoint.sh (Docker)."""

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "build_landmark_index.py"


def _parser():
    spec = importlib.util.spec_from_file_location("build_landmark_index", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.build_parser()


def test_parser_accepts_the_entrypoint_command():
    # copie de la ligne de scripts/entrypoint.sh :
    #   python scripts/build_landmark_index.py --refs-dir "$refs_dir" --qdrant-url "$QDRANT_URL"
    args = _parser().parse_args(["--refs-dir", "data/landmarks/refs", "--qdrant-url", "http://qdrant:6333"])
    assert args.refs_dir == "data/landmarks/refs" and args.qdrant_url == "http://qdrant:6333"


def test_parser_accepts_an_empty_qdrant_url():
    # hors Docker, QDRANT_URL peut etre vide
    assert _parser().parse_args(["--refs-dir", "x", "--qdrant-url", ""]).qdrant_url == ""


def test_parser_defaults_and_rebuild_flag():
    args = _parser().parse_args(["--rebuild"])
    assert args.rebuild is True and args.refs_dir is None and args.qdrant_url is None
