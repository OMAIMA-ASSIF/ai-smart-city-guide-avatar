#!/bin/sh
# Demarrage du conteneur backend : attend Qdrant, construit les index vides
# (si les scripts des modules correspondants sont presents), puis lance le serveur.
set -eu

log() {
    printf '[entrypoint] %s\n' "$*"
}

QDRANT_URL="${QDRANT_URL:-}"
QDRANT_WAIT_RETRIES="${QDRANT_WAIT_RETRIES:-60}"
QDRANT_WAIT_INTERVAL="${QDRANT_WAIT_INTERVAL:-2}"

wait_for_qdrant() {
    if [ -z "$QDRANT_URL" ] || [ "$QDRANT_URL" = ":memory:" ]; then
        log "QDRANT_URL non defini : demarrage sans attente de Qdrant"
        return 0
    fi

    attempt=1
    while [ "$attempt" -le "$QDRANT_WAIT_RETRIES" ]; do
        if python - "$QDRANT_URL" <<'PY'
import sys
import urllib.request

base = sys.argv[1].rstrip("/")
for path in ("/readyz", "/healthz"):
    try:
        with urllib.request.urlopen(base + path, timeout=2) as response:
            if response.status == 200:
                sys.exit(0)
    except Exception:
        pass
sys.exit(1)
PY
        then
            log "Qdrant pret sur $QDRANT_URL"
            return 0
        fi
        log "Attente de Qdrant ($attempt/$QDRANT_WAIT_RETRIES) sur $QDRANT_URL..."
        attempt=$((attempt + 1))
        sleep "$QDRANT_WAIT_INTERVAL"
    done

    log "ERREUR : Qdrant injoignable sur $QDRANT_URL"
    return 1
}

collection_has_points() {
    python - "$1" <<'PY'
import json
import os
import sys
import urllib.request

name = sys.argv[1]
base = os.environ.get("QDRANT_URL", "").rstrip("/")
if not base or base == ":memory:":
    sys.exit(1)
try:
    with urllib.request.urlopen(f"{base}/collections/{name}", timeout=3) as response:
        payload = json.load(response)
    result = payload.get("result") or {}
    count = result.get("points_count")
    if count is None:
        count = result.get("vectors_count", 0)
    sys.exit(0 if count and int(count) > 0 else 1)
except Exception:
    sys.exit(1)
PY
}

build_indexes_if_needed() {
    landmarks_collection="${LANDMARKS_COLLECTION:-landmarks}"
    if [ ! -f scripts/build_landmark_index.py ]; then
        log "build_landmark_index.py absent : index des lieux ignore"
    elif collection_has_points "$landmarks_collection"; then
        log "Index des lieux deja present ($landmarks_collection)"
    else
        log "Index des lieux vide : construction ($landmarks_collection)"
        refs_dir="${REFS_DIR:-data/landmarks/refs}"
        if ! python scripts/build_landmark_index.py --refs-dir "$refs_dir" --qdrant-url "$QDRANT_URL"; then
            log "AVERTISSEMENT : construction de l'index des lieux echouee"
        fi
    fi

    knowledge_collection="${KNOWLEDGE_COLLECTION:-knowledge}"
    if [ ! -f scripts/ingest_corpus.py ]; then
        log "ingest_corpus.py absent : index du corpus ignore"
    elif collection_has_points "$knowledge_collection"; then
        log "Index du corpus deja present ($knowledge_collection)"
    else
        log "Index du corpus vide : ingestion ($knowledge_collection)"
        if ! python scripts/ingest_corpus.py; then
            log "AVERTISSEMENT : ingestion du corpus echouee"
        fi
    fi
}

mkdir -p /app/data/.cache/torch /app/data/.cache/huggingface 2>/dev/null || true

wait_for_qdrant
build_indexes_if_needed

log "Lancement du serveur : $*"
exec "$@"
