"""Télécharge des articles Wikipédia / Wikivoyage vers data/corpus/raw + sources.csv.

Usage (depuis travel-avatar-backend/) :
    python scripts/fetch_corpus.py --langs fr en --limit 10
"""
import time
import argparse
import csv
import datetime as dt
import json
import re
from pathlib import Path

import requests
import yaml

BACKEND = Path(__file__).resolve().parent.parent
RAW = BACKEND / "data" / "corpus" / "raw"
SOURCES_CSV = BACKEND / "data" / "corpus" / "sources.csv"
LANDMARKS_JSON = BACKEND / "data" / "landmarks" / "landmarks.json"
HEADERS = {"User-Agent": "SmartCityGuideMorocco/1.0 (projet universitaire ENSET; contact: ton-email@exemple.com)"}
LICENSE = "CC BY-SA 4.0"

# Sections sans intérêt pour le guide (comparaison en minuscules)
SKIP_SECTIONS = {
    "notes et références", "références", "notes", "voir aussi", "liens externes",
    "bibliographie", "références", "references", "see also", "external links",
    "further reading", "notes and references", "sources",
}

# Repli si landmarks.json n'existe pas encore : id -> (city_id, {lang: nom})
FALLBACK_LANDMARKS = {
    "koutoubia": ("marrakech", {"fr": "Mosquée Koutoubia", "en": "Koutoubia Mosque"}),
    "bahia-palace": ("marrakech", {"fr": "Palais de la Bahia", "en": "Bahia Palace"}),
}

# Corrections manuelles si la recherche tombe sur une mauvaise page : (id, lang) -> titre exact
TITLE_OVERRIDES: dict[tuple[str, str], str] = {}

# Villes (Wikivoyage : visite pratique) : city_id -> {lang: titre}
CITIES = {
    "marrakech": {"fr": "Marrakech", "en": "Marrakech", "ar": "مراكش"},
    "fes": {"fr": "Fès", "en": "Fez", "ar": "فاس"},
    "rabat": {"fr": "Rabat", "en": "Rabat", "ar": "الرباط"},
}


def api(domain: str, params: dict) -> dict:
    for attempt in range(6):
        r = requests.get(f"https://{domain}/w/api.php", params={**params, "format": "json"},
                         headers=HEADERS, timeout=30)
        if r.status_code == 429:
            try:
                wait = int(r.headers.get("Retry-After", ""))
            except ValueError:
                wait = 10 * (attempt + 1)
            print(f"  ... limite atteinte (429), pause de {wait}s")
            time.sleep(wait)
            continue
        r.raise_for_status()
        time.sleep(1)          # pause polie entre deux requêtes
        return r.json()
    raise RuntimeError("Trop de réponses 429, réessaie dans quelques minutes")


def search_title(domain: str, query: str) -> str | None:
    data = api(domain, {"action": "query", "list": "search", "srsearch": query, "srlimit": 1})
    if "error" in data:
        print(f"  ! erreur Wikipédia pour {query!r} : {data['error'].get('info')}")
    hits = data.get("query", {}).get("search", [])
    return hits[0]["title"] if hits else None


def fetch_extract(domain: str, title: str) -> tuple[str, str] | None:
    data = api(domain, {"action": "query", "prop": "extracts", "explaintext": 1,
                        "titles": title, "redirects": 1})
    if "query" not in data:
        print(f"  ! réponse sans article pour {title!r} : {data.get('error', data)}")
        return None
    page = next(iter(data["query"]["pages"].values()))
    if "missing" in page or not page.get("extract"):
        return None
    return page["title"], page["extract"]


def to_markdown(extract: str) -> str:
    """== Titre == -> ## Titre ; retire les sections inutiles."""
    parts = re.split(r"^==\s*([^=].*?)\s*==\s*$", extract, flags=re.M)
    out = [parts[0].strip()]
    for title, body in zip(parts[1::2], parts[2::2]):
        if title.strip().lower() in SKIP_SECTIONS:
            continue
        body = re.sub(r"^===+\s*(.+?)\s*===+\s*$", r"### \1", body, flags=re.M)
        out.append(f"## {title.strip()}\n{body.strip()}")
    return "\n\n".join(p for p in out if p)


def write_doc(landmark_id, city_id, lang, project, title, text, tags) -> Path | None:
    domain = f"{lang}.{project}.org"
    url = f"https://{domain}/wiki/{title.replace(' ', '_')}"
    body = to_markdown(text)
    if len(body) < 500:
        print(f"  ! texte trop court, ignoré : {title} ({lang})")
        return None
    meta_id = f"{landmark_id or city_id}_{lang}_{project}"
    header = "\n".join([
        "---",
        f"id: {meta_id}",
        f"title: {json.dumps(title, ensure_ascii=False)}",
        f"lang: {lang}",
        f"source_url: {json.dumps(url, ensure_ascii=False)}",
        f"license: {LICENSE}",
        f"retrieved_at: {dt.date.today().isoformat()}",
        f"landmark_id: {landmark_id or 'null'}",
        f"city_id: {city_id}",
        f"tags: [{', '.join(tags)}]",
        "---", "", ""])
    folder = RAW / (landmark_id or city_id)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{lang}_{project}.md"
    path.write_text(header + body + "\n", encoding="utf-8", newline="\n")
    print(f"  ok {path.relative_to(BACKEND)}  <-  {title}")
    return path


def load_landmarks() -> dict:
    """id -> (city_id, {lang: nom})."""
    if not LANDMARKS_JSON.exists():
        print("landmarks.json absent : utilisation de la liste de repli")
        return FALLBACK_LANDMARKS
    items = json.loads(LANDMARKS_JSON.read_text(encoding="utf-8"))
    if isinstance(items, dict):
        items = items.get("landmarks", list(items.values()))
    return {i["id"]: (i.get("city_id"), i.get("name", {})) for i in items}


def rebuild_sources_csv():
    rows = []
    for md in sorted(RAW.rglob("*.md")):
        meta = yaml.safe_load(md.read_text(encoding="utf-8").split("---", 2)[1])
        rows.append([meta["id"], meta["title"], meta["source_url"],
                     meta["license"], meta["retrieved_at"]])
    SOURCES_CSV.parent.mkdir(parents=True, exist_ok=True)
    with open(SOURCES_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "title", "source_url", "license", "retrieved_at"])
        w.writerows(rows)
    print(f"\nsources.csv : {len(rows)} documents")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="retélécharger même si le fichier existe")
    ap.add_argument("--langs", nargs="+", default=["fr", "en"])
    ap.add_argument("--limit", type=int, default=None, help="nombre max de lieux")
    ap.add_argument("--no-cities", action="store_true")
    
    args = ap.parse_args()

    landmarks = list(load_landmarks().items())[: args.limit]
    for lm_id, (city_id, names) in landmarks:
        print(f"\n[{lm_id}]")
        for lang in args.langs:
            domain = f"{lang}.wikipedia.org"
            title = TITLE_OVERRIDES.get((lm_id, lang))
            if not title:
                query = names.get(lang) or names.get("fr") or lm_id
                title = search_title(domain, query)
            found = fetch_extract(domain, title) if title else None
            if found:
                write_doc(lm_id, city_id, lang, "wikipedia", *found, ["history", "architecture"])
            else:
                print(f"  ! introuvable ({lang})")

    if not args.no_cities:
        for city_id, titles in CITIES.items():
            print(f"\n[ville {city_id}]")
            for lang in args.langs:
                # Wikivoyage n'existe pas en arabe : on prend Wikipédia
                project = "wikipedia" if lang == "ar" else "wikivoyage"
                found = fetch_extract(f"{lang}.{project}.org", titles.get(lang, city_id))
                if found:
                    write_doc(None, city_id, lang, project, *found, ["travel", "practical"])
                else:
                    print(f"  ! introuvable ({lang})")

    rebuild_sources_csv()


if __name__ == "__main__":
    main()