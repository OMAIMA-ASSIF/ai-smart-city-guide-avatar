"""Verification avant demonstration du kit M5 (GO / NO-GO).

Controles effectues :
- cles API presentes (variables d'environnement ou .env) et modules reels actifs ;
- Qdrant joignable et collection knowledge non vide (l'index des lieux M1 est un fichier
  local data/landmarks/index/landmarks.npz, verifie indirectement par la reconnaissance) ;
- /health du backend et page du frontend ;
- reconnaissance reelle sur une photo connue (koutoubia) et rejet d'une photo hors domaine ;
- itineraire reel calcule (ville differente de la fixture Marrakech) et recherche corpus reelle ;
- compte de demonstration (connexion, /me, itineraires sauvegardes) ;
- poignee de main WebRTC (/offer) pour l'avatar.

Affiche GO si aucun controle n'echoue, sinon NO-GO et code de sortie 1.
Exemples depuis travel-avatar-backend/ :
    python scripts/demo_check.py
    python scripts/demo_check.py --skip-webrtc
    python scripts/demo_check.py --backend-url http://localhost:3001 --frontend-url http://localhost:8080
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Mapping

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent

DEFAULT_BACKEND_URL = "http://localhost:3001"
DEFAULT_FRONTEND_URL = "http://localhost:8080"
DEFAULT_QDRANT_URL = "http://localhost:6333"

DEFAULT_EMAIL = "demo@morocco.travel"
DEFAULT_PASSWORD = "demo1234"

RECOGNIZED_PHOTO = Path("data/landmarks/eval/in_domain/koutoubia/08.jpg")
UNKNOWN_PHOTO = Path("data/landmarks/eval/out_of_domain/01_rissani_1.jpg")

REQUIRED_KEYS = (
    "GROQ_API_KEY",
    "CARTESIA_API_KEY",
    "SERPER_API_KEY",
    "GOOGLE_MAPS_API_KEY",
)
PLACEHOLDER_KEYS = {
    "test-key",
    "seed-offline",
    "dev-groq-key",
    "dev-cartesia-key",
    "dev-serper-key",
    "dev-google-maps-key",
    "dev-tavus-key",
}
TRACKED_ENV_KEYS = (
    *REQUIRED_KEYS,
    "TAVUS_API_KEY",
    "AVATAR_VIDEO_ENABLED",
    "MOCK_MODULES",
    "LANDMARKS_COLLECTION",
    "KNOWLEDGE_COLLECTION",
    "QDRANT_URL",
)

# Valeurs de docs/fixtures/landmark_result.recognized.json (echelle de démo, pas l'echelle reelle).
FIXTURE_THRESHOLDS = {"hi": 0.85, "lo": 0.6, "margin": 0.05}
FIXTURE_SCORES = (0.91, 0.62, 0.48)

DEFAULT_ITINERARY_CITY = "rabat"
ITINERARY_START_DATE = "2026-12-29"

OK = "ok"
FAIL = "fail"
INFO = "info"


def _env_default(name: str, fallback: str) -> str:
    return os.getenv(name) or fallback


@dataclass
class HttpResponse:
    status: int
    body: bytes
    headers: dict[str, str]


@dataclass
class CheckResult:
    name: str
    status: str  # OK | FAIL | INFO
    detail: str


def default_http(
    method: str,
    url: str,
    *,
    body: bytes | None = None,
    headers: Mapping[str, str] | None = None,
    timeout: float = 60.0,
) -> HttpResponse:
    """Requete HTTP simple (stdlib) ; les erreurs HTTP deviennent une reponse, pas une exception."""
    request = urllib.request.Request(url, data=body, headers=dict(headers or {}), method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return HttpResponse(response.status, response.read(), dict(response.headers))
    except urllib.error.HTTPError as exc:
        return HttpResponse(exc.code, exc.read(), dict(exc.headers or {}))


def parse_env_file(path: Path) -> dict[str, str]:
    """Lit un fichier .env (KEY=VALUE, commentaires, guillemets simples ou doubles)."""
    values: dict[str, str] = {}
    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export "):].strip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].strip()
        if key:
            values[key] = value
    return values


def load_effective_env(
    env_file: Path | None,
    repo_root: Path,
    backend_dir: Path,
    environ: Mapping[str, str],
) -> tuple[dict[str, str], Path | None]:
    """Fichier .env (backend/.env sinon racine/.env) puis variables d'environnement prioritaires."""
    source: Path | None = None
    if env_file is not None:
        candidate = Path(env_file)
        if candidate.is_file():
            source = candidate
    else:
        for candidate in (backend_dir / ".env", repo_root / ".env"):
            if candidate.is_file():
                source = candidate
                break

    values = parse_env_file(source) if source is not None else {}
    for key in TRACKED_ENV_KEYS:
        if key in environ:
            values[key] = environ[key]
    return values, source


def _valid_key(value: str | None) -> bool:
    if not value:
        return False
    cleaned = value.strip()
    if len(cleaned) < 8:
        return False
    if cleaned in PLACEHOLDER_KEYS:
        return False
    if cleaned.startswith("<") and cleaned.endswith(">"):
        return False
    return True


def _parse_bool(raw: str | None, default: bool = True) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _preview(body: bytes, limit: int = 160) -> str:
    text = body.decode("utf-8", errors="replace").replace("\r", " ").replace("\n", " ").strip()
    return text[:limit] + ("..." if len(text) > limit else "")


def _json_body(response: HttpResponse) -> Any:
    return json.loads(response.body.decode("utf-8"))


def _is_landmark_fixture(payload: Any) -> bool:
    """Detecte la fixture reconnue (seuils 0.85/0.6/0.05 et scores 0.91/0.62/0.48)."""
    if not isinstance(payload, dict):
        return False
    thresholds = payload.get("thresholds") or {}
    try:
        thresholds_match = all(
            abs(float(thresholds.get(key)) - value) < 1e-4
            for key, value in FIXTURE_THRESHOLDS.items()
        )
    except (TypeError, ValueError):
        thresholds_match = False
    scores: list[float] = []
    for candidate in payload.get("top_k") or []:
        try:
            scores.append(float(candidate.get("score")))
        except (AttributeError, TypeError, ValueError):
            continue
    scores_match = any(
        abs(score - fixture_score) < 1e-4
        for score in scores
        for fixture_score in FIXTURE_SCORES
    )
    return thresholds_match and scores_match


def build_local_webrtc_offer() -> dict[str, str]:
    """Cree une offre SDP locale minimale (audio + video + data channel) avec aiortc."""
    import asyncio

    from aiortc import RTCPeerConnection

    async def _make() -> dict[str, str]:
        peer = RTCPeerConnection()
        try:
            peer.createDataChannel("images")
            peer.addTransceiver("audio", direction="sendrecv")
            peer.addTransceiver("video", direction="sendrecv")
            offer = await peer.createOffer()
            await peer.setLocalDescription(offer)
            description = peer.localDescription
            return {"sdp": description.sdp, "type": description.type}
        finally:
            await peer.close()

    return asyncio.run(_make())


class DemoChecker:
    def __init__(
        self,
        *,
        http: Callable[..., HttpResponse] = default_http,
        backend_url: str = DEFAULT_BACKEND_URL,
        frontend_url: str = DEFAULT_FRONTEND_URL,
        qdrant_url: str = DEFAULT_QDRANT_URL,
        env_file: Path | str | None = None,
        environ: Mapping[str, str] | None = None,
        repo_root: Path = REPO_ROOT,
        backend_dir: Path = BACKEND_DIR,
        email: str = DEFAULT_EMAIL,
        password: str = DEFAULT_PASSWORD,
        recognized_photo: Path | str | None = None,
        unknown_photo: Path | str | None = None,
        expected_landmark: str = "koutoubia",
        itinerary_city: str = DEFAULT_ITINERARY_CITY,
        collections: list[str] | None = None,
        use_webrtc: bool = True,
        webrtc_offer_factory: Callable[[], dict[str, str]] | None = None,
        timeout: float = 60.0,
    ) -> None:
        self.http = http
        self.backend_url = backend_url.rstrip("/")
        self.frontend_url = frontend_url.rstrip("/")
        self.qdrant_url = qdrant_url.rstrip("/")
        self.repo_root = Path(repo_root)
        self.backend_dir = Path(backend_dir)
        self.email = email
        self.password = password
        self.expected_landmark = expected_landmark
        self.itinerary_city = itinerary_city
        self.collections = list(collections) if collections is not None else None
        self.use_webrtc = use_webrtc
        self.webrtc_offer_factory = webrtc_offer_factory or build_local_webrtc_offer
        self.timeout = timeout

        self.recognized_photo = (
            Path(recognized_photo)
            if recognized_photo is not None
            else self.backend_dir / RECOGNIZED_PHOTO
        )
        self.unknown_photo = (
            Path(unknown_photo)
            if unknown_photo is not None
            else self.backend_dir / UNKNOWN_PHOTO
        )

        self.env, self.env_source = load_effective_env(
            Path(env_file) if env_file is not None else None,
            self.repo_root,
            self.backend_dir,
            os.environ if environ is None else environ,
        )

    # ------------------------------------------------------------------ configuration
    def _avatar_video_enabled(self) -> bool:
        return _parse_bool(self.env.get("AVATAR_VIDEO_ENABLED"), default=True)

    def _required_collections(self) -> list[str]:
        if self.collections is not None:
            return self.collections
        return [
            self.env.get("KNOWLEDGE_COLLECTION") or "knowledge",
        ]

    def check_config(self) -> list[CheckResult]:
        results: list[CheckResult] = []
        avatar_enabled = self._avatar_video_enabled()
        required = list(REQUIRED_KEYS)
        if avatar_enabled:
            required.append("TAVUS_API_KEY")
        missing = [key for key in required if not _valid_key(self.env.get(key))]
        source = f"fichier {self.env_source}" if self.env_source else "variables d'environnement"
        if missing:
            detail = f"cles manquantes ou factices : {', '.join(missing)} ({source})"
            if avatar_enabled and "TAVUS_API_KEY" in missing:
                detail += " ; ou definir AVATAR_VIDEO_ENABLED=false"
            results.append(CheckResult("Cles API", FAIL, detail))
        else:
            results.append(
                CheckResult("Cles API", OK, f"{len(required)}/{len(required)} cles presentes ({source})")
            )

        raw_mock = self.env.get("MOCK_MODULES")
        if raw_mock is None:
            mocked = {"landmark", "knowledge", "itinerary"}
            origin = "MOCK_MODULES non defini"
        else:
            mocked = {module.strip() for module in raw_mock.split(",") if module.strip()}
            origin = "MOCK_MODULES renseigne"
        if mocked:
            results.append(
                CheckResult(
                    "Mode reel",
                    FAIL,
                    f"modules simules actifs : {', '.join(sorted(mocked))} ({origin}) ; "
                    "mettre MOCK_MODULES= vide dans .env puis redemarrer le backend",
                )
            )
        else:
            results.append(CheckResult("Mode reel", OK, "MOCK_MODULES vide : M1/M2/M3 reels"))

        mode = (
            "AVATAR_VIDEO_ENABLED=true (avatar video Tavus)"
            if avatar_enabled
            else "AVATAR_VIDEO_ENABLED=false (WebRTC audio + avatar 3D local)"
        )
        results.append(CheckResult("Avatar", INFO, mode))
        return results

    # ------------------------------------------------------------------ infrastructure
    def check_qdrant(self) -> list[CheckResult]:
        name = "Qdrant"
        try:
            response = self.http("GET", f"{self.qdrant_url}/collections", timeout=self.timeout)
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {self.qdrant_url} : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} sur /collections : {_preview(response.body)}")]
        try:
            payload = _json_body(response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON sur /collections")]
        collections = (payload.get("result") or {}).get("collections") or []
        names = {item.get("name") for item in collections if isinstance(item, dict)}
        required = self._required_collections()
        missing = [item for item in required if item not in names]
        if missing:
            present = ", ".join(sorted(str(item) for item in names if item)) or "aucune"
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"collections absentes : {', '.join(missing)} (presentes : {present})",
                )
            ]

        counts: list[str] = []
        for collection in required:
            url = f"{self.qdrant_url}/collections/{urllib.parse.quote(collection, safe='')}"
            try:
                item_response = self.http("GET", url, timeout=self.timeout)
            except Exception as exc:
                return [CheckResult(name, FAIL, f"injoignable sur {url} : {exc}")]
            if item_response.status != 200:
                return [
                    CheckResult(
                        name,
                        FAIL,
                        f"HTTP {item_response.status} sur /collections/{collection}",
                    )
                ]
            try:
                info = (_json_body(item_response).get("result") or {})
            except ValueError:
                return [CheckResult(name, FAIL, f"reponse non JSON pour {collection}")]
            count = info.get("points_count")
            if count is None:
                count = info.get("vectors_count", 0)
            try:
                count = int(count or 0)
            except (TypeError, ValueError):
                count = 0
            if count <= 0:
                return [
                    CheckResult(
                        name,
                        FAIL,
                        f"collection '{collection}' vide (0 point) : lancer l'indexation ou redemarrer le backend",
                    )
                ]
            counts.append(f"{collection}={count} points")
        return [CheckResult(name, OK, f"{self.qdrant_url} ; " + ", ".join(counts))]

    def check_backend_health(self) -> list[CheckResult]:
        name = "Backend /health"
        try:
            response = self.http("GET", f"{self.backend_url}/health", timeout=self.timeout)
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {self.backend_url} : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} : {_preview(response.body)}")]
        try:
            payload = _json_body(response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON")]
        if payload.get("status") != "ok":
            return [CheckResult(name, FAIL, f"statut inattendu : {payload.get('status')!r}")]
        transport = payload.get("transport", "?")
        return [CheckResult(name, OK, f"HTTP 200, transport={transport}")]

    def check_frontend(self) -> list[CheckResult]:
        name = "Frontend"
        try:
            response = self.http("GET", f"{self.frontend_url}/", timeout=self.timeout)
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {self.frontend_url} : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} sur {self.frontend_url}/")]
        if not response.body.strip():
            return [CheckResult(name, FAIL, "page vide")]
        return [CheckResult(name, OK, f"{self.frontend_url} HTTP 200")]

    # ------------------------------------------------------------------ modules reels
    def _recognize(self, photo: Path) -> dict[str, Any]:
        if not photo.is_file():
            raise FileNotFoundError(f"photo introuvable : {photo}")
        content_type = mimetypes.guess_type(photo.name)[0] or "image/jpeg"
        response = self.http(
            "POST",
            f"{self.backend_url}/api/landmark/identify?lang=fr",
            body=photo.read_bytes(),
            headers={"Content-Type": content_type},
            timeout=self.timeout,
        )
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status} ({_preview(response.body)})")
        payload = _json_body(response)
        if not isinstance(payload, dict):
            raise RuntimeError("reponse JSON inattendue")
        return payload

    def check_landmark_known(self) -> list[CheckResult]:
        name = "Reconnaissance photo connue"
        try:
            payload = self._recognize(self.recognized_photo)
        except Exception as exc:
            return [CheckResult(name, FAIL, str(exc))]
        if _is_landmark_fixture(payload):
            return [
                CheckResult(
                    name,
                    FAIL,
                    "reponse fixture detectee : MOCK_MODULES=landmark actif ou reconnaisseur non charge cote serveur",
                )
            ]
        status = payload.get("status")
        landmark = payload.get("landmark") or {}
        landmark_id = landmark.get("id") if isinstance(landmark, dict) else None
        if status != "recognized" or landmark_id != self.expected_landmark:
            top = ", ".join(
                f"{c.get('id')}={c.get('score')}"
                for c in (payload.get("top_k") or [])[:3]
                if isinstance(c, dict)
            )
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"attendu recognized/{self.expected_landmark}, obtenu {status}/{landmark_id} (top: {top or 'aucun'})",
                )
            ]
        score = next(
            (
                c.get("score")
                for c in (payload.get("top_k") or [])
                if isinstance(c, dict) and c.get("id") == self.expected_landmark
            ),
            None,
        )
        return [
            CheckResult(
                name,
                OK,
                f"{self.recognized_photo.name} -> {landmark_id} recognized (score={score})",
            )
        ]

    def check_landmark_unknown(self) -> list[CheckResult]:
        name = "Rejet photo hors domaine"
        try:
            payload = self._recognize(self.unknown_photo)
        except Exception as exc:
            return [CheckResult(name, FAIL, str(exc))]
        if _is_landmark_fixture(payload):
            return [
                CheckResult(
                    name,
                    FAIL,
                    "reponse fixture detectee : MOCK_MODULES=landmark actif ou reconnaisseur non charge cote serveur",
                )
            ]
        status = payload.get("status")
        landmark = payload.get("landmark")
        if status == "recognized" or landmark is not None:
            landmark_id = landmark.get("id") if isinstance(landmark, dict) else None
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"photo hors domaine acceptee a tort : status={status}, landmark={landmark_id}",
                )
            ]
        if status not in {"unknown", "uncertain"}:
            return [CheckResult(name, FAIL, f"statut inattendu : {status!r}")]
        return [
            CheckResult(name, OK, f"{self.unknown_photo.name} -> {status} (aucun lieu affirme)")
        ]

    def check_itinerary(self) -> list[CheckResult]:
        name = "Itineraire reel (M3)"
        payload = {
            "city_ids": [self.itinerary_city],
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
        }
        url = f"{self.backend_url}/api/itinerary?start_date={ITINERARY_START_DATE}"
        try:
            response = self.http(
                "POST",
                url,
                body=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                timeout=self.timeout,
            )
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {url} : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} : {_preview(response.body)}")]
        try:
            data = _json_body(response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON")]
        days = [day for day in (data.get("days") or []) if isinstance(day, dict)]
        if not days:
            return [CheckResult(name, FAIL, "aucun jour renvoye")]
        cities = [day.get("city_id") for day in days]
        steps = [step for day in days for step in (day.get("steps") or [])]
        if self.itinerary_city not in cities:
            if "marrakech" in cities and self.itinerary_city != "marrakech":
                return [
                    CheckResult(
                        name,
                        FAIL,
                        f"fixture Marrakech renvoyee pour une demande a {self.itinerary_city} "
                        "(MOCK_MODULES=itinerary actif cote serveur ?)",
                    )
                ]
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"ville demandee '{self.itinerary_city}' absente (villes recues : {', '.join(map(str, cities))})",
                )
            ]
        if not steps:
            return [CheckResult(name, FAIL, "itineraire sans etape")]
        return [
            CheckResult(
                name,
                OK,
                f"{self.itinerary_city} : {len(days)} jour(s), {len(steps)} etape(s)",
            )
        ]

    def check_knowledge(self) -> list[CheckResult]:
        name = "Connaissances reelles (M2)"
        query = urllib.parse.urlencode(
            {"q": "Koutoubia Marrakech", "lang": "fr", "landmark_id": "koutoubia", "k": 3}
        )
        url = f"{self.backend_url}/api/knowledge/search?{query}"
        try:
            response = self.http("GET", url, timeout=self.timeout)
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {self.backend_url} : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} : {_preview(response.body)}")]
        try:
            data = _json_body(response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON")]
        if "answer_id" in data:
            return [
                CheckResult(
                    name,
                    FAIL,
                    "reponse fixture detectee : MOCK_MODULES=knowledge actif cote serveur",
                )
            ]
        items = [item for item in (data.get("items") or []) if isinstance(item, dict)]
        if not items:
            return [
                CheckResult(
                    name,
                    FAIL,
                    "aucune source renvoyee (index Qdrant knowledge ou embeddings a verifier)",
                )
            ]
        missing_source = [item for item in items if not item.get("title") or not item.get("source_url")]
        if missing_source:
            return [CheckResult(name, FAIL, "source sans titre ou sans URL")]
        first = items[0]
        return [
            CheckResult(
                name,
                OK,
                f"{len(items)} source(s), ex. {first.get('title')} ({first.get('source_url')})",
            )
        ]

    # ------------------------------------------------------------------ compte demo
    def check_demo_account(self) -> list[CheckResult]:
        name = "Compte de demonstration"
        try:
            login_response = self.http(
                "POST",
                f"{self.backend_url}/auth/login",
                body=json.dumps({"email": self.email, "password": self.password}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                timeout=self.timeout,
            )
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur {self.backend_url} : {exc}")]

        if login_response.status == 401:
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"connexion refusee (401) pour {self.email} : lancer scripts/seed_db.py "
                    "ou verifier --email/--password",
                )
            ]
        if login_response.status != 200:
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"HTTP {login_response.status} sur /auth/login : {_preview(login_response.body)}",
                )
            ]
        try:
            login_data = _json_body(login_response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON sur /auth/login")]
        token = login_data.get("access_token")
        if not token:
            return [CheckResult(name, FAIL, "reponse de connexion sans access_token")]

        headers = {"Authorization": f"Bearer {token}"}
        try:
            me_response = self.http("GET", f"{self.backend_url}/me", headers=headers, timeout=self.timeout)
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur /me : {exc}")]
        if me_response.status != 200:
            return [
                CheckResult(name, FAIL, f"HTTP {me_response.status} sur /me : {_preview(me_response.body)}")
            ]
        try:
            me = _json_body(me_response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON sur /me")]
        user = me.get("user") or {}
        if str(user.get("email", "")).lower() != self.email.strip().lower():
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"email /me inattendu : {user.get('email')!r} au lieu de {self.email!r}",
                )
            ]

        try:
            itineraries_response = self.http(
                "GET",
                f"{self.backend_url}/itineraries",
                headers=headers,
                timeout=self.timeout,
            )
        except Exception as exc:
            return [CheckResult(name, FAIL, f"injoignable sur /itineraries : {exc}")]
        if itineraries_response.status != 200:
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"HTTP {itineraries_response.status} sur /itineraries : {_preview(itineraries_response.body)}",
                )
            ]
        try:
            itineraries = _json_body(itineraries_response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON sur /itineraries")]
        if not isinstance(itineraries, list):
            return [CheckResult(name, FAIL, "reponse inattendue sur /itineraries")]
        if len(itineraries) < 2:
            return [
                CheckResult(
                    name,
                    FAIL,
                    f"{len(itineraries)} itineraire(s) sauvegarde(s) pour {self.email} ; "
                    "en attendre 2 (relancer scripts/seed_db.py)",
                )
            ]
        titles = [str(item.get("title", "?")) for item in itineraries[:3] if isinstance(item, dict)]
        return [
            CheckResult(
                name,
                OK,
                f"{self.email} ({user.get('name', '?')}), {len(itineraries)} itineraires : "
                + ", ".join(titles),
            )
        ]

    # ------------------------------------------------------------------ WebRTC
    def check_webrtc(self) -> list[CheckResult]:
        name = "WebRTC / avatar"
        if not self.use_webrtc:
            return [CheckResult(name, INFO, "verification /offer ignoree (--skip-webrtc)")]
        try:
            offer = self.webrtc_offer_factory()
        except Exception as exc:
            return [CheckResult(name, FAIL, f"impossible de creer une offre SDP locale (aiortc) : {exc}")]
        payload = {
            "sdp": offer["sdp"],
            "type": offer.get("type", "offer"),
            "language": "fr",
            "participant_id": "demo-check",
        }
        try:
            response = self.http(
                "POST",
                f"{self.backend_url}/offer",
                body=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                timeout=self.timeout,
            )
        except Exception as exc:
            return [CheckResult(name, FAIL, f"/offer injoignable : {exc}")]
        if response.status != 200:
            return [CheckResult(name, FAIL, f"HTTP {response.status} sur /offer : {_preview(response.body)}")]
        try:
            answer = _json_body(response)
        except ValueError:
            return [CheckResult(name, FAIL, "reponse non JSON sur /offer")]
        if not isinstance(answer, dict) or answer.get("error"):
            detail = answer.get("error") if isinstance(answer, dict) else _preview(response.body)
            return [CheckResult(name, FAIL, f"/offer en erreur : {detail}")]
        sdp = str(answer.get("sdp") or "")
        if not sdp:
            return [CheckResult(name, FAIL, "reponse /offer sans SDP (champs: " + ", ".join(sorted(answer)) + ")")]
        if "m=audio" not in sdp:
            return [CheckResult(name, FAIL, "SDP answer sans piste audio")]
        video = " + video" if "m=video" in sdp else ""
        mode = (
            "avatar video Tavus"
            if self._avatar_video_enabled()
            else "audio + avatar 3D local"
        )
        return [
            CheckResult(
                name,
                OK,
                f"answer SDP recu (pc_id={answer.get('pc_id', '?')}, audio{video}, {mode})",
            )
        ]

    # ------------------------------------------------------------------ execution
    def run(self) -> list[CheckResult]:
        checks: list[tuple[str, Callable[[], list[CheckResult]]]] = [
            ("Configuration", self.check_config),
            ("Qdrant", self.check_qdrant),
            ("Backend /health", self.check_backend_health),
            ("Frontend", self.check_frontend),
            ("Reconnaissance", self.check_landmark_known),
            ("Reconnaissance", self.check_landmark_unknown),
            ("Itineraire", self.check_itinerary),
            ("Connaissances", self.check_knowledge),
            ("Compte demo", self.check_demo_account),
            ("WebRTC", self.check_webrtc),
        ]
        results: list[CheckResult] = []
        for label, check in checks:
            try:
                produced = check()
                if not produced:
                    produced = [CheckResult(label, FAIL, "aucun resultat")]
                results.extend(produced)
            except Exception as exc:  # filet de securite : une panne ne doit pas masquer le verdict
                results.append(CheckResult(label, FAIL, f"erreur inattendue : {type(exc).__name__}: {exc}"))
        return results


def format_results(results: list[CheckResult]) -> str:
    labels = {OK: "[OK]  ", FAIL: "[FAIL]", INFO: "[INFO]"}
    lines = [f"{labels.get(result.status, '[????]')} {result.name} : {result.detail}" for result in results]
    failures = sum(1 for result in results if result.status == FAIL)
    successes = sum(1 for result in results if result.status == OK)
    verdict = "GO" if failures == 0 else "NO-GO"
    lines.append("")
    lines.append(f"Verdict : {verdict} ({successes} controle(s) OK, {failures} echec(s))")
    return "\n".join(lines)


def has_failures(results: list[CheckResult]) -> bool:
    return any(result.status == FAIL for result in results)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Verification GO / NO-GO du kit de demonstration.")
    parser.add_argument(
        "--backend-url",
        default=_env_default("DEMO_BACKEND_URL", DEFAULT_BACKEND_URL),
        help=f"URL du backend FastAPI (defaut : {DEFAULT_BACKEND_URL}).",
    )
    parser.add_argument(
        "--frontend-url",
        default=_env_default("DEMO_FRONTEND_URL", DEFAULT_FRONTEND_URL),
        help=f"URL du frontend (defaut : {DEFAULT_FRONTEND_URL}).",
    )
    parser.add_argument(
        "--qdrant-url",
        default=_env_default("DEMO_QDRANT_URL", DEFAULT_QDRANT_URL),
        help=f"URL HTTP de Qdrant vue depuis la machine (defaut : {DEFAULT_QDRANT_URL}).",
    )
    parser.add_argument("--env-file", default=None, help="Fichier .env a lire (defaut : backend/.env sinon racine/.env).")
    parser.add_argument("--email", default=_env_default("DEMO_EMAIL", DEFAULT_EMAIL))
    parser.add_argument("--password", default=_env_default("DEMO_PASSWORD", DEFAULT_PASSWORD))
    parser.add_argument("--expected-landmark", default="koutoubia")
    parser.add_argument("--itinerary-city", default=DEFAULT_ITINERARY_CITY)
    parser.add_argument("--recognized-photo", default=None, help="Photo connue a tester (defaut : koutoubia/08.jpg).")
    parser.add_argument("--unknown-photo", default=None, help="Photo hors domaine a tester (defaut : out_of_domain/01_rissani_1.jpg).")
    parser.add_argument("--timeout", type=float, default=60.0, help="Delai HTTP en secondes (defaut : 60).")
    parser.add_argument("--skip-webrtc", action="store_true", help="Ne pas tester la poignee de main /offer.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    checker = DemoChecker(
        backend_url=args.backend_url,
        frontend_url=args.frontend_url,
        qdrant_url=args.qdrant_url,
        env_file=args.env_file,
        email=args.email,
        password=args.password,
        recognized_photo=args.recognized_photo,
        unknown_photo=args.unknown_photo,
        expected_landmark=args.expected_landmark,
        itinerary_city=args.itinerary_city,
        use_webrtc=not args.skip_webrtc,
        timeout=args.timeout,
    )
    print("=== Verification du kit de demo ===")
    print(f"Backend : {args.backend_url} | Frontend : {args.frontend_url} | Qdrant : {args.qdrant_url}")
    results = checker.run()
    print(format_results(results))
    return 1 if has_failures(results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
