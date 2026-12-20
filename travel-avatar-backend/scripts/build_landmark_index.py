#!/usr/bin/env python
"""Construit l'index des photos de reference (un vecteur CLIP par photo) et le sauvegarde.

Usage (depuis travel-avatar-backend/) :
    python scripts/build_landmark_index.py             # construit si l'index est absent ou perime
    python scripts/build_landmark_index.py --rebuild   # force la reconstruction

L'index est ecrit dans data/landmarks/index/landmarks.npz (ignore par Git). Il est perime des qu'une photo de
reference ou le modele change : le script le detecte grace a une signature.
"""

import argparse
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.vision.embedder import DEFAULT_MODEL, DEFAULT_PRETRAINED, ClipEmbedder  # noqa: E402
from src.vision.index import DEFAULT_INDEX_PATH, LandmarkIndex, references_signature  # noqa: E402
from src.vision.registry import DEFAULT_LANDMARKS_FILE, LANDMARKS_DIR, LandmarkRegistry  # noqa: E402


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--landmarks", default=str(DEFAULT_LANDMARKS_FILE), help="fichier landmarks.json")
    ap.add_argument("--refs-dir", default=None,
                    help="dossier des photos de reference (defaut : data/landmarks/refs) ; les chemins de "
                         "landmarks.json sont lus a partir de son dossier parent")
    ap.add_argument("--qdrant-url", default=None,
                    help="accepte pour compatibilite avec scripts/entrypoint.sh, ignore : l'index est un fichier local")
    ap.add_argument("--out", default=str(DEFAULT_INDEX_PATH), help="fichier d'index a ecrire")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--pretrained", default=DEFAULT_PRETRAINED)
    ap.add_argument("--device", default=os.getenv("CLIP_DEVICE"), help="cpu ou cuda (defaut : automatique)")
    ap.add_argument("--rebuild", action="store_true", help="reconstruit meme si l'index est a jour")
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.qdrant_url:
        print(f"Note : --qdrant-url ({args.qdrant_url}) est ignore, l'index est enregistre dans un fichier local.")
    base_dir = Path(args.refs_dir).resolve().parent if args.refs_dir else LANDMARKS_DIR
    registry = LandmarkRegistry.from_file(args.landmarks, check_files=args.refs_dir is None)
    signature = references_signature(registry, args.model, args.pretrained, base_dir)
    out = Path(args.out)

    if out.exists() and not args.rebuild:
        existing = LandmarkIndex.load(out)
        if existing.signature == signature:
            print(f"Index deja a jour : {len(existing)} vecteurs pour {len(existing.place_ids)} lieux ({out})")
            return 0
        print("Index perime (photos ou modele modifies) : reconstruction.")

    embedder = ClipEmbedder(args.model, args.pretrained, args.device)
    print(f"Chargement du modele {args.model} ({args.pretrained}) sur {embedder.device} ...", flush=True)
    start = time.time()
    index = LandmarkIndex.build(registry, embedder, base_dir, signature=signature)
    index.save(out)
    print(f"Index construit : {len(index)} vecteurs pour {len(index.place_ids)} lieux "
          f"en {time.time() - start:.0f} s ({out})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
