#!/usr/bin/env python
"""Construit les jeux d'images de M1 depuis Wikimedia Commons (licences libres uniquement).

Pour chaque lieu de data/landmarks/landmarks.json :
  - N_REF_EXTRA photos de reference supplementaires  -> data/landmarks/refs/<id>/02.jpg ...
  - N_TEST photos de test (jamais des references)    -> data/landmarks/eval/in_domain/<id>/NN.jpg
Plus N_OOD photos hors liste (pour calibrer l'abstention) -> data/landmarks/eval/out_of_domain/.

Ecrit aussi :
  data/landmarks/SOURCES.csv       source, auteur et licence de chaque image
  data/landmarks/eval/labels.csv   path,label,split (jeu de test)
  data/landmarks/LICENSES.md       attribution lisible

Garanties : licences CC BY / CC BY-SA / CC0 / domaine public seulement (pas de NC ni ND), JPEG verifie par
Pillow, redimensionne a 800 px et re-encode (les metadonnees EXIF sont supprimees), quasi-doublons ecartes
(dHash) entre references, tests et hors liste.

Usage (depuis travel-avatar-backend/) :
    python scripts/fetch_landmark_images.py                 # tout
    python scripts/fetch_landmark_images.py --only koutoubia,bahia-palace --skip-ood
Necessite : Pillow. Acces reseau a commons.wikimedia.org.
"""

import argparse
import csv
import hashlib
import html
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "landmarks"
API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "landmark-dataset-builder/1.0 (student project)"}

N_REF_EXTRA = 4
N_TEST = 10
THUMB = 800
MAX_BYTES = 6_000_000
HASH_DIST = 8  # distance de Hamming (sur 64 bits) en dessous de laquelle deux images sont des quasi-doublons
DELAY = 1.0

# Sites marocains absents de la liste, monuments etrangers et scenes courantes : tous "inconnus".
OOD_CATEGORIES = [
    ("Rissani", 4), ("Erg Chebbi", 4), ("Todgha Gorge", 4), ("Kasbah of Telouet", 4),
    ("Alhambra", 1), ("Hagia Sophia", 1), ("Eiffel Tower", 1), ("Colosseum", 1), ("Taj Mahal", 1),
    ("Sagrada Família", 1), ("Great Mosque of Kairouan", 1), ("Statue of Liberty", 1), ("Burj Khalifa", 1),
    ("Palace of Westminster", 1), ("Brandenburg Gate", 1), ("Sydney Opera House", 1), ("Angkor Wat", 2),
    ("Machu Picchu", 2), ("Alcázar of Seville", 1), ("Petra", 1),
]
OOD_SEARCHES = [
    ("tajine dish", 2), ("kitchen interior", 2), ("domestic cat", 2), ("bicycle street", 2),
    ("forest path", 2), ("sandy beach", 2), ("living room interior", 2), ("city traffic street", 2),
    ("snowy mountain landscape", 2), ("camel desert", 2),
]

LICENSE_OK = re.compile(r"^(cc[- ]by(-sa)?[- ][\d.]+.*|cc0.*|public domain.*|pd.*)$", re.I)
LICENSE_BAD = re.compile(r"(^|[-\s])(nc|nd)([-\s]|$)|fair use|gfdl", re.I)
BAD_TITLE = re.compile(
    r"\b(maps?|plans?|drawings?|diagrams?|logos?|posters?|stamps?|flags?|collages?|montages?|paintings?|"
    r"postcards?|engravings?|sketch(es)?|illustrations?|aerial|satellite|screenshots?|icons?|manuscripts?|"
    r"documents?|panoramas?)\b|coat of arms",
    re.I,
)
BAD_SUBCAT = re.compile(
    r"(map|plan|drawing|painting|poster|stamp|postcard|engraving|illustration|people|event|festival|history|"
    r"historical|panorama|aerial|diagram|model|replica|film|video|audio|document|media|by photographer| by |"
    r"objects|display|ablution|incidental|views from|vestibule|mihrab|minbar|doors?|library|clock|quarters|"
    r"chambers|passages|annex|\bdar\b|borj|joannes|lateral|student)",
    re.I,
)
# Liste blanche : on ne garde que les sous-categories qui montrent le lieu comme un touriste le photographie.
GOOD_SUBCAT = re.compile(
    r"(courtyard|entrance|minaret|exterior|fa[cç]ade|walls|remote views|views of|gate|interior|prayer hall|"
    r"square|garden|ramparts|dome|tower|medina)",
    re.I,
)
# Gros plans et objets : exclus pour les lieux (pas pour les images hors liste).
DETAIL_TITLE = re.compile(
    r"\b(ceilings?|doors?|doorway|tiles?|tilework|zellij|zellige|details?|inscriptions?|plaques?|calligraphy|"
    r"windows?|lamps?|lanterns?|carpets?|capitals?|stucco|cedar|woodwork|carvings?|close[- ]?up|selfie|"
    r"self[- ]portrait|portrait|museum|exhibit\w*|display\w*|pattern|ornament\w*|fountain|mihrab|minbar|shop|"
    r"souvenirs?|food|cat|dog)\b",
    re.I,
)

cache_dir: Path | None = None


def log(*a):
    print(*a, flush=True)


def cache_path(url: str) -> Path | None:
    return cache_dir / hashlib.sha1(url.encode()).hexdigest() if cache_dir else None


def http_get(url: str) -> bytes:
    key = cache_path(url)
    if key and key.exists():
        return key.read_bytes()
    last = None
    for attempt in range(7):
        try:
            time.sleep(DELAY)
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                raw = r.read(MAX_BYTES + 1)
            if key:
                key.write_bytes(raw)
            return raw
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(15 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"echec reseau : {url} ({last})")


RETRY_CODES = {"cirrussearch-too-busy-error", "ratelimited", "maxlag", "internal_api_error_DBQueryError"}


def api(params: dict) -> dict:
    """Appelle l'API Commons. Une reponse `error` (ex. recherche saturee) n'est JAMAIS mise en cache :
    on la retente avec une pause croissante, ou on leve une erreur si elle est definitive."""
    q = {"format": "json", "formatversion": "2", **params}
    url = API + "?" + urllib.parse.urlencode(q)
    for attempt in range(8):
        try:
            d = json.loads(http_get(url))
        except json.JSONDecodeError:
            d = {"error": {"code": "not-json", "info": "reponse non JSON"}}
        err = d.get("error")
        if not err:
            return d
        key = cache_path(url)
        if key and key.exists():
            key.unlink()
        if err.get("code") not in RETRY_CODES and err.get("code") != "not-json":
            raise RuntimeError(f"erreur API Commons : {err}")
        log(f"    (API occupee : {err.get('code')}, nouvel essai dans {20 * (attempt + 1)} s)")
        time.sleep(20 * (attempt + 1))
    raise RuntimeError(f"API Commons indisponible : {url}")


def strip_html(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


IIPROPS = "url|size|mime|extmetadata"
META = "LicenseShortName|LicenseUrl|Artist|Credit"


def to_candidate(title: str, ii: dict) -> dict:
    md = ii.get("extmetadata", {})

    def mv(k):
        return strip_html(md.get(k, {}).get("value", ""))

    return {
        "title": title, "thumb": ii.get("thumburl"), "w": ii.get("width", 0), "h": ii.get("height", 0),
        "mime": ii.get("mime"), "page": ii.get("descriptionurl"), "license": mv("LicenseShortName"),
        "license_url": mv("LicenseUrl"), "author": mv("Artist") or mv("Credit"),
    }


def _collect(generator_params: dict, pages: int) -> list[dict]:
    out, cont = [], {}
    for _ in range(pages):
        d = api({
            "action": "query", "prop": "imageinfo", "iiprop": IIPROPS, "iiurlwidth": THUMB,
            "iiextmetadatafilter": META, **generator_params, **cont,
        })
        for p in d.get("query", {}).get("pages", []):
            ii = (p.get("imageinfo") or [None])[0]
            if ii:
                out.append(to_candidate(p["title"], ii))
        if "continue" in d:
            cont = d["continue"]
        else:
            break
    return out


def files_in_category(cat: str, pages: int = 2, per_page: int = 50) -> list[dict]:
    return _collect({"generator": "categorymembers", "gcmtitle": "Category:" + cat, "gcmtype": "file",
                     "gcmlimit": per_page}, pages)


def search_files(query: str) -> list[dict]:
    return _collect({"generator": "search", "gsrsearch": f"{query} filetype:bitmap", "gsrnamespace": 6,
                     "gsrlimit": 40}, 1)


def subcategories(cat: str) -> list[str]:
    d = api({"action": "query", "list": "categorymembers", "cmtitle": "Category:" + cat,
             "cmtype": "subcat", "cmlimit": 50})
    return [m["title"][len("Category:"):] for m in d.get("query", {}).get("categorymembers", [])]


def accept(c: dict, strict: bool = False) -> bool:
    """strict=True pour les lieux : rejette en plus les gros plans / objets (voir DETAIL_TITLE)."""
    if c["mime"] != "image/jpeg" or not c["thumb"]:
        return False
    if strict and DETAIL_TITLE.search(c["title"]):
        return False
    if c["w"] < 1000 or c["h"] < 600 or not (0.6 <= c["w"] / c["h"] <= 2.2):
        return False
    lic = c["license"]
    if not lic or not LICENSE_OK.match(lic) or LICENSE_BAD.search(lic):
        return False
    return not BAD_TITLE.search(c["title"])


def order_key(c: dict, seed: str) -> str:
    return hashlib.sha1((seed + c["title"]).encode()).hexdigest()


def dhash(img: Image.Image) -> int:
    px = list(img.convert("L").resize((9, 8), Image.LANCZOS).getdata())
    bits = 0
    for r in range(8):
        for c in range(8):
            bits = (bits << 1) | int(px[r * 9 + c] > px[r * 9 + c + 1])
    return bits


def too_similar(h: int, seen: list[int]) -> bool:
    return any(bin(h ^ s).count("1") <= HASH_DIST for s in seen)


def download(c: dict, strict: bool = False) -> Image.Image | None:
    try:
        raw = http_get(c["thumb"])
        if len(raw) > MAX_BYTES:
            return None
        img = Image.open(io.BytesIO(raw))
        img.load()
        if img.format != "JPEG":
            return None
        img = img.convert("RGB")
        img.thumbnail((THUMB, THUMB), Image.LANCZOS)
        if strict:  # dessin au trait (presque blanc) ou image quasi noire : pas une photo utilisable
            hist = img.convert("L").histogram()
            n = sum(hist)
            if sum(hist[236:]) / n > 0.55 or sum(hist[:25]) / n > 0.6:
                return None
        return img
    except Exception as e:  # image corrompue ou reseau : on passe a la suivante
        log(f"    ! ignoree ({c['title']}) : {e}")
        return None


def save(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "JPEG", quality=88, optimize=True)  # re-encodage : supprime l'EXIF


def mentions_other(title: str, others: list[str]) -> bool:
    t = title.lower().replace("_", " ")
    return any(o in t for o in others)


def pick(cands: list[dict], need: int, seen: list[int], others: list[str], used: set, seed: str,
         strict: bool = False):
    """Telecharge les candidats dans un ordre pseudo-aleatoire stable jusqu'a en avoir `need` d'acceptes."""
    chosen = []
    for c in sorted(cands, key=lambda c: order_key(c, seed)):
        if len(chosen) == need:
            break
        if c["title"] in used or mentions_other(c["title"], others):
            continue
        img = download(c, strict)
        if img is None:
            continue
        h = dhash(img)
        if too_similar(h, seen):
            continue
        seen.append(h)
        used.add(c["title"])
        chosen.append((c, img))
    return chosen


def rel(p: Path) -> str:
    return p.relative_to(DATA).as_posix()


def main() -> int:
    global cache_dir
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="ids separes par des virgules")
    ap.add_argument("--skip-ood", action="store_true")
    ap.add_argument("--only-ood", action="store_true", help="ne refait que les images hors liste")
    ap.add_argument("--cache", help="dossier de cache des telechargements (reprise rapide)")
    args = ap.parse_args()
    if args.cache:
        cache_dir = Path(args.cache)
        cache_dir.mkdir(parents=True, exist_ok=True)

    landmarks = json.loads((DATA / "landmarks.json").read_text("utf-8"))
    categories = json.loads((DATA / "commons_categories.json").read_text("utf-8"))
    only = set(args.only.split(",")) if args.only else None

    sources_path = DATA / "SOURCES.csv"
    fields = ["path", "role", "label", "commons_title", "source_url", "license", "license_url", "author"]
    rows: dict[str, dict] = {}
    if sources_path.exists():
        for r in csv.DictReader(sources_path.open(encoding="utf-8")):
            rows[r["path"]] = r

    def cat_list(lid: str) -> list[str]:
        v = categories[lid]
        return v if isinstance(v, list) else [v]

    # images ecartees a la main apres relecture visuelle (selfies, gravures, plaques...)
    exclude_file = DATA / "exclude_titles.txt"
    excluded = {l.strip() for l in exclude_file.read_text("utf-8").splitlines()
                if l.strip() and not l.startswith("#")} if exclude_file.exists() else set()

    others_names = {lm["id"]: [lm["name"]["en"].lower(), cat_list(lm["id"])[0].lower()] for lm in landmarks}
    types = {lm["id"]: lm["type"] for lm in landmarks}

    def others_for(lm: dict) -> list[str]:
        """Noms des AUTRES lieux a eviter dans les titres. Le nom d'une ville n'exclut pas un monument
        de cette ville (ex. 'Bab Mansour, Meknes') ; seuls les monuments excluent les titres des villes."""
        return [n for k, v in others_names.items() if k != lm["id"]
                and (lm["type"] == "city" or types[k] != "city") for n in v]
    seen: list[int] = []  # empreintes de toutes les images retenues ou existantes
    used: set[str] = set()
    # lieux a refaire : on oublie leur ancienne selection (sinon ses images seraient "deja utilisees")
    redo = set() if args.only_ood else {lm["id"] for lm in landmarks if not only or lm["id"] in only}
    for k in [k for k, r in rows.items() if r["label"] in redo and r["role"] in ("ref", "test")]:
        del rows[k]
    for r in rows.values():
        used.add(r["commons_title"])
    used |= excluded  # une image ecartee n'est jamais reprise (ni en lieu, ni en hors liste)
    # images des lieux qu'on ne refait pas : leurs empreintes comptent pour eviter les doublons entre lieux
    for p in list((DATA / "refs").rglob("*.jpg")) + list((DATA / "eval" / "in_domain").rglob("*.jpg")):
        place = p.parent.name
        if place not in redo:
            seen.append(dhash(Image.open(p).convert("RGB")))

    # --- lieux --------------------------------------------------------------------------------
    for lm in landmarks:
        lid = lm["id"]
        if args.only_ood or (only and lid not in only):
            continue
        log(f"== {lid}")
        # repartir de zero pour ce lieu
        for p in (DATA / "refs" / lid).glob("*.jpg"):
            p.unlink()
        for p in (DATA / "eval" / "in_domain" / lid).glob("*.jpg"):
            p.unlink()
        for k in [k for k, r in rows.items() if r["label"] == lid and r["role"] in ("ref", "test")]:
            used.discard(rows[k]["commons_title"])
            del rows[k]

        cats = cat_list(lid)
        cat = cats[0]
        cands = []
        for c0 in cats:  # villes : liste de categories ciblees (la categorie generale melange tout)
            cands += files_in_category(c0)
        n_direct = len(cands)
        if lm["type"] != "city":  # monuments : on ajoute les sous-categories de la liste blanche
            other_names = others_for(lm)
            subs = [s for s in subcategories(cat)
                    if GOOD_SUBCAT.search(s) and not BAD_SUBCAT.search(s) and not mentions_other(s, other_names)][:6]
            for s in subs:
                cands += files_in_category(s, pages=1, per_page=30)
            if subs:
                log(f"   sous-categories retenues : {subs}")
        good = [c for c in {c["title"]: c for c in cands}.values() if accept(c, strict=True)]
        log(f"   categories {cats}: {n_direct} fichiers directs, {len(cands)} au total, {len(good)} acceptables")

        other_names = others_for(lm)
        # fichiers directs d'abord (meilleure fiabilite de l'etiquette), puis sous-categories
        direct_titles = {c["title"] for c in cands[:n_direct]}
        ordered = [c for c in good if c["title"] in direct_titles] + [c for c in good if c["title"] not in direct_titles]
        # on tire dans l'ordre : le melange pseudo-aleatoire est applique dans chaque groupe
        picked = []
        for group in ([c for c in ordered if c["title"] in direct_titles],
                      [c for c in ordered if c["title"] not in direct_titles]):
            if len(picked) >= N_REF_EXTRA + N_TEST:
                break
            picked += pick(group, N_REF_EXTRA + N_TEST - len(picked), seen, other_names, used, lid, strict=True)
        if len(picked) < N_REF_EXTRA + N_TEST:
            log(f"   ! seulement {len(picked)} images retenues sur {N_REF_EXTRA + N_TEST} voulues")

        for i, (c, img) in enumerate(picked):
            if i < N_REF_EXTRA:
                role, path = "ref", DATA / "refs" / lid / f"{i + 2:02d}.jpg"
            else:
                role, path = "test", DATA / "eval" / "in_domain" / lid / f"{i - N_REF_EXTRA + 1:02d}.jpg"
            save(img, path)
            rows[rel(path)] = {"path": rel(path), "role": role, "label": lid, "commons_title": c["title"],
                               "source_url": c["page"], "license": c["license"],
                               "license_url": c["license_url"], "author": c["author"]}
        log(f"   {sum(1 for r in rows.values() if r['label'] == lid and r['role'] == 'ref')} refs, "
            f"{sum(1 for r in rows.values() if r['label'] == lid and r['role'] == 'test')} tests")

    # --- hors liste ---------------------------------------------------------------------------
    if not args.skip_ood and not only:
        log("== hors liste")
        for p in (DATA / "eval" / "out_of_domain").glob("*.jpg"):
            p.unlink()
        for k in [k for k, r in rows.items() if r["role"] == "ood"]:
            used.discard(rows[k]["commons_title"])
            del rows[k]
        all_names = [n for v in others_names.values() for n in v]
        n = 0
        jobs = [("cat", name, k) for name, k in OOD_CATEGORIES] + [("search", q, k) for q, k in OOD_SEARCHES]
        for kind, name, k in jobs:
            try:
                cands = files_in_category(name, pages=1) if kind == "cat" else search_files(name)
            except Exception as e:
                log(f"   ! {name}: {e}")
                continue
            good = [c for c in cands if accept(c)]
            got = pick(good, k, seen, all_names, used, "ood-" + name)
            log(f"   {kind:6} {name!r}: {len(good)} acceptables, {len(got)} retenues")
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
            for j, (c, img) in enumerate(got):
                n += 1
                path = DATA / "eval" / "out_of_domain" / f"{n:02d}_{slug}_{j + 1}.jpg"
                save(img, path)
                rows[rel(path)] = {"path": rel(path), "role": "ood", "label": "unknown",
                                   "commons_title": c["title"], "source_url": c["page"], "license": c["license"],
                                   "license_url": c["license_url"], "author": c["author"]}
        log(f"   total hors liste : {n}")

    # --- fichiers de sortie -------------------------------------------------------------------
    ordered_rows = sorted(rows.values(), key=lambda r: (r["role"], r["label"], r["path"]))
    with sources_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(ordered_rows)

    labels_path = DATA / "eval" / "labels.csv"
    labels_path.parent.mkdir(parents=True, exist_ok=True)
    with labels_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["path", "label", "split"])
        for r in ordered_rows:
            if r["role"] in ("test", "ood"):
                w.writerow([r["path"].removeprefix("eval/"), r["label"],
                            "in_domain" if r["role"] == "test" else "out_of_domain"])

    def cell(s: str, n: int = 70) -> str:
        s = s.replace("|", "/").replace("\n", " ")
        return s if len(s) <= n else s[: n - 1] + "…"

    lines = [
        "# Licences des images (data/landmarks)", "",
        "Images issues de **Wikimedia Commons**, licences libres uniquement (CC BY, CC BY-SA, CC0, domaine public).",
        "Chaque image a ete redimensionnee (800 px max) et re-encodee ; les metadonnees EXIF ont ete supprimees.",
        "Detail complet (titre Commons, URL de la page, URL de la licence) : `SOURCES.csv`.", "",
        "| Image | Auteur | Licence | Source |", "|---|---|---|---|",
    ]
    for r in ordered_rows:
        lines.append(f"| `{r['path']}` | {cell(r['author'])} | {cell(r['license'], 30)} | [page]({r['source_url']}) |")
    (DATA / "LICENSES.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    if redo:  # le registre pointe vers toutes les references disponibles
        lm_path = DATA / "landmarks.json"
        data = json.loads(lm_path.read_text("utf-8"))
        for e in data:
            if e["id"] in redo:
                e["ref_images"] = sorted(rel(p) for p in (DATA / "refs" / e["id"]).glob("*.jpg"))
        lm_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    log(f"\nTermine : {len(rows)} images listees dans SOURCES.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())
