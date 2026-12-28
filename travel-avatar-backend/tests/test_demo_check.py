"""Tests du script scripts/demo_check.py avec des reponses HTTP simulees."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlsplit

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "demo_check.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("demo_check_script", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[spec.name] = module  # requis par dataclasses + annotations differees
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def demo():
    return _load_module()


class FakeHttp:
    def __init__(self, demo_module, handler):
        self.demo = demo_module
        self.handler = handler
        self.calls: list[SimpleNamespace] = []

    def __call__(self, method, url, *, body=None, headers=None, timeout=60.0):
        headers = dict(headers or {})
        self.calls.append(SimpleNamespace(method=method, url=url, body=body, headers=headers, timeout=timeout))
        result = self.handler(method, url, body, headers)
        if isinstance(result, self.demo.HttpResponse):
            return result
        if isinstance(result, bytes):
            return self.demo.HttpResponse(200, result, {"Content-Type": "text/html"})
        return self.demo.HttpResponse(200, json.dumps(result).encode("utf-8"), {"Content-Type": "application/json"})

    def respond(self, status, payload):
        if isinstance(payload, bytes):
            body = payload
        else:
            body = json.dumps(payload).encode("utf-8")
        return self.demo.HttpResponse(status, body, {"Content-Type": "application/json"})

    def urls(self):
        return [call.url for call in self.calls]


def _write_env(tmp_path, **overrides):
    values = {
        "GROQ_API_KEY": "gsk_fake_cle_demo_123456",
        "CARTESIA_API_KEY": "sk_cartesia_fake_123456",
        "SERPER_API_KEY": "serper_fake_cle_123456",
        "GOOGLE_MAPS_API_KEY": "gmaps_fake_cle_123456",
        "AVATAR_VIDEO_ENABLED": "false",
        "MOCK_MODULES": "",
    }
    values.update(overrides)
    path = tmp_path / "demo.env"
    path.write_text(
        "\n".join(f"{key}={value}" for key, value in values.items()) + "\n",
        encoding="utf-8",
    )
    return path


def _photos(tmp_path):
    known = tmp_path / "koutoubia.jpg"
    unknown = tmp_path / "rissani.jpg"
    known.write_bytes(b"koutoubia-photo")
    unknown.write_bytes(b"rissani-photo")
    return known, unknown


def _make_checker(demo, tmp_path, handler, **kwargs):
    known, unknown = _photos(tmp_path)
    http = FakeHttp(demo, handler)
    defaults = dict(
        http=http,
        backend_url="http://backend.test:3001",
        frontend_url="http://frontend.test:8080",
        qdrant_url="http://qdrant.test:6333",
        env_file=_write_env(tmp_path),
        environ={},
        recognized_photo=known,
        unknown_photo=unknown,
        webrtc_offer_factory=lambda: {"sdp": "v=0\r\no=- offer", "type": "offer"},
        timeout=5.0,
    )
    defaults.update(kwargs)
    return demo.DemoChecker(**defaults), http


def _real_landmark_known():
    return {
        "status": "recognized",
        "landmark": {
            "id": "koutoubia",
            "name": "Mosquee Koutoubia",
            "city": "Marrakech",
            "lat": 31.6237,
            "lng": -7.9937,
        },
        "top_k": [
            {"id": "koutoubia", "name": "Mosquee Koutoubia", "score": 0.5455},
            {"id": "kasbah-mosque", "name": "Mosquee Kasbah", "score": 0.4895},
        ],
        "thresholds": {"hi": 0.4503, "lo": 0.3985, "margin": 0.03},
        "latency_ms": 120,
        "image_id": None,
    }


def _real_landmark_unknown():
    return {
        "status": "unknown",
        "landmark": None,
        "top_k": [{"id": "ait-benhaddou", "name": "Ait Benhaddou", "score": 0.3449}],
        "thresholds": {"hi": 0.4503, "lo": 0.3985, "margin": 0.03},
        "latency_ms": 110,
        "image_id": None,
    }


def _fixture_landmark_recognized():
    return {
        "status": "recognized",
        "landmark": {"id": "koutoubia", "name": "Koutoubia Mosque", "city": "Marrakech", "lat": 31.6, "lng": -7.9},
        "top_k": [
            {"id": "koutoubia", "name": "Koutoubia Mosque", "score": 0.91},
            {"id": "hassan-tower", "name": "Hassan Tower", "score": 0.62},
            {"id": "bahia-palace", "name": "Bahia Palace", "score": 0.48},
        ],
        "thresholds": {"hi": 0.85, "lo": 0.6, "margin": 0.05},
        "latency_ms": 180,
        "image_id": "img-001",
    }


def _success_handler(**overrides):
    state = {
        "landmark_known": _real_landmark_known(),
        "landmark_unknown": _real_landmark_unknown(),
        "itinerary_city": "rabat",
        "itinerary_steps": 5,
        "knowledge": {
            "items": [
                {
                    "n": 1,
                    "title": "Koutoubia",
                    "source_url": "https://fr.wikipedia.org/wiki/Mosquee_Koutoubia",
                    "license": "CC BY-SA 4.0",
                    "lang": "fr",
                    "snippet": "La Koutoubia est une mosquee de Marrakech.",
                }
            ]
        },
        "itineraries": [
            {"id": 1, "title": "Fes, medina et savoirs (2 jours)"},
            {"id": 2, "title": "Marrakech historique et palais (1 jour)"},
        ],
        "qdrant_points": {"landmarks": 148, "knowledge": 2635},
    }
    state.update(overrides)

    def handler(method, url, body, headers):
        parsed = urlsplit(url)
        if parsed.netloc == "frontend.test:8080" and parsed.path == "/":
            return b"<html><body>Morocco Travel</body></html>"
        if parsed.netloc == "qdrant.test:6333":
            if method == "GET" and parsed.path == "/collections":
                names = [{"name": "landmarks"}, {"name": "knowledge"}]
                return {"result": {"collections": names}}
            if method == "GET" and parsed.path.startswith("/collections/"):
                name = parsed.path.rsplit("/", 1)[-1]
                return {"result": {"points_count": state["qdrant_points"].get(name, 0)}}
        if parsed.netloc == "backend.test:3001":
            if method == "GET" and parsed.path == "/health":
                return {"status": "ok", "message": "running", "transport": "webrtc"}
            if method == "POST" and parsed.path == "/api/landmark/identify":
                if body == b"koutoubia-photo":
                    return state["landmark_known"]
                if body == b"rissani-photo":
                    return state["landmark_unknown"]
            if method == "POST" and parsed.path == "/api/itinerary":
                steps = [{"index": i, "poi": {"id": f"poi-{i}"}} for i in range(state["itinerary_steps"])]
                return {
                    "itinerary_id": "it-check",
                    "days": [{"day": 0, "city_id": state["itinerary_city"], "steps": steps}],
                }
            if method == "GET" and parsed.path == "/api/knowledge/search":
                return state["knowledge"]
            if method == "POST" and parsed.path == "/auth/login":
                return {
                    "user": {"id": 1, "email": "demo@morocco.travel", "name": "Visiteur Demo", "language": "fr"},
                    "access_token": "token-demo",
                    "refresh_token": "refresh-demo",
                    "token_type": "bearer",
                }
            if method == "GET" and parsed.path == "/me":
                assert headers.get("Authorization") == "Bearer token-demo"
                return {
                    "user": {"id": 1, "email": "demo@morocco.travel", "name": "Visiteur Demo", "language": "fr"},
                    "stats": {"trips": 0, "favorites": 0, "itineraries": len(state["itineraries"]), "landmarks_identified": 0},
                }
            if method == "GET" and parsed.path == "/itineraries":
                assert headers.get("Authorization") == "Bearer token-demo"
                return state["itineraries"]
            if method == "POST" and parsed.path == "/offer":
                return {
                    "sdp": "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
                    "type": "answer",
                    "pc_id": "pc-check",
                }
        return 404

    return handler


def test_parse_env_file_handles_comments_quotes_and_export(tmp_path, demo):
    env = tmp_path / ".env"
    env.write_text(
        "# commentaire\n"
        "GROQ_API_KEY=\"gsk_1234567890\"\n"
        "export MOCK_MODULES=\n"
        "AVATAR_VIDEO_ENABLED=false # pas de video\n"
        "LANDMARKS_COLLECTION='landmarks'\n"
        "SANS_EGAL\n",
        encoding="utf-8",
    )
    values = demo.parse_env_file(env)
    assert values["GROQ_API_KEY"] == "gsk_1234567890"
    assert values["MOCK_MODULES"] == ""
    assert values["AVATAR_VIDEO_ENABLED"] == "false"
    assert values["LANDMARKS_COLLECTION"] == "landmarks"
    assert "SANS_EGAL" not in values


def test_load_env_prefers_process_environment(tmp_path, demo):
    env = _write_env(tmp_path, GROQ_API_KEY="file-key-123456")
    values, source = demo.load_effective_env(env, tmp_path, tmp_path, {"GROQ_API_KEY": "env-key-123456"})
    assert source == env
    assert values["GROQ_API_KEY"] == "env-key-123456"


def test_go_when_all_checks_pass(tmp_path, demo):
    checker, http = _make_checker(demo, tmp_path, _success_handler())

    results = checker.run()
    report = demo.format_results(results)

    assert [result for result in results if result.status == demo.FAIL] == []
    assert "Verdict : GO" in report
    assert not demo.has_failures(results)
    # Les controles ont bien appele les vrais endpoints (pas seulement la config).
    urls = "\n".join(http.urls())
    for expected in (
        "/collections/landmarks",
        "/health",
        "/api/landmark/identify?lang=fr",
        "/api/itinerary?start_date=",
        "/api/knowledge/search?",
        "/auth/login",
        "/itineraries",
        "/offer",
    ):
        assert expected in urls


def test_config_fails_on_missing_placeholder_keys_and_mocked_modules(tmp_path, demo):
    env = tmp_path / "partial.env"
    env.write_text(
        "\n".join(
            [
                "GROQ_API_KEY=test-key",
                "CARTESIA_API_KEY=",
                "SERPER_API_KEY=court",
                "GOOGLE_MAPS_API_KEY=gmaps_fake_cle_123456",
                "AVATAR_VIDEO_ENABLED=true",
                "MOCK_MODULES=landmark,knowledge,itinerary",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    checker = demo.DemoChecker(env_file=env, environ={}, backend_url="http://backend.test:3001")
    results = checker.check_config()
    by_name = {result.name: result for result in results if result.name != "Avatar"}

    assert by_name["Cles API"].status == demo.FAIL
    for key in ("GROQ_API_KEY", "CARTESIA_API_KEY", "SERPER_API_KEY", "TAVUS_API_KEY"):
        assert key in by_name["Cles API"].detail
    assert "GOOGLE_MAPS_API_KEY" not in by_name["Cles API"].detail
    assert by_name["Mode reel"].status == demo.FAIL
    assert "landmark" in by_name["Mode reel"].detail
    assert any(result.name == "Avatar" and result.status == demo.INFO for result in results)


def test_config_tavus_is_optional_when_video_disabled(tmp_path, demo):
    disabled = demo.DemoChecker(
        env_file=_write_env(tmp_path, AVATAR_VIDEO_ENABLED="false"), environ={}
    )
    results = {result.name: result for result in disabled.check_config()}
    assert results["Cles API"].status == demo.OK
    assert results["Mode reel"].status == demo.OK

    enabled_env = _write_env(tmp_path, AVATAR_VIDEO_ENABLED="true")
    enabled = demo.DemoChecker(env_file=enabled_env, environ={})
    enabled_results = {result.name: result for result in enabled.check_config()}
    assert enabled_results["Cles API"].status == demo.FAIL
    assert "TAVUS_API_KEY" in enabled_results["Cles API"].detail


def test_config_treats_unset_mock_modules_as_mocked(demo):
    checker = demo.DemoChecker(
        env_file="fichier-inexistant.env",
        environ={
            "GROQ_API_KEY": "gsk_fake_123456",
            "CARTESIA_API_KEY": "cartesia_fake_123456",
            "SERPER_API_KEY": "serper_fake_123456",
            "GOOGLE_MAPS_API_KEY": "gmaps_fake_123456",
            "AVATAR_VIDEO_ENABLED": "false",
        },
        backend_url="http://backend.test:3001",
    )
    results = {result.name: result for result in checker.check_config()}
    assert results["Mode reel"].status == demo.FAIL
    assert "non defini" in results["Mode reel"].detail


def test_landmark_fixture_is_detected(tmp_path, demo):
    fixture = _fixture_landmark_recognized()

    def handler(method, url, body, headers):
        return fixture

    checker, _ = _make_checker(demo, tmp_path, handler)
    known = checker.check_landmark_known()[0]
    unknown = checker.check_landmark_unknown()[0]

    assert known.status == demo.FAIL and "fixture" in known.detail
    assert unknown.status == demo.FAIL and "fixture" in unknown.detail


def test_landmark_wrong_result_and_accepted_out_of_domain_fail(tmp_path, demo):
    wrong_known = _real_landmark_unknown()
    accepted_unknown = dict(_real_landmark_known(), status="recognized")
    accepted_unknown["landmark"] = {"id": "koutoubia", "name": "Koutoubia", "city": "Marrakech"}
    accepted_unknown["top_k"] = [{"id": "koutoubia", "name": "Koutoubia", "score": 0.52}]
    payloads = {b"koutoubia-photo": wrong_known, b"rissani-photo": accepted_unknown}

    checker, _ = _make_checker(demo, tmp_path, lambda method, url, body, headers: payloads[body])
    known = checker.check_landmark_known()[0]
    unknown = checker.check_landmark_unknown()[0]

    assert known.status == demo.FAIL and "attendu recognized/koutoubia" in known.detail
    assert unknown.status == demo.FAIL and "acceptee a tort" in unknown.detail


def test_itinerary_fixture_marrakech_is_detected(tmp_path, demo):
    checker, _ = _make_checker(
        demo,
        tmp_path,
        _success_handler(itinerary_city="marrakech", itinerary_steps=3),
        itinerary_city="rabat",
    )
    result = checker.check_itinerary()[0]
    assert result.status == demo.FAIL
    assert "fixture Marrakech" in result.detail


def test_knowledge_fixture_is_detected(tmp_path, demo):
    fixture = {
        "answer_id": "ans-001",
        "items": [
            {
                "n": 1,
                "title": "Koutoubia",
                "source_url": "https://en.wikipedia.org/wiki/Koutoubia",
                "license": "CC BY-SA 4.0",
                "lang": "en",
                "snippet": "Minaret of the largest mosque of Marrakech.",
            }
        ],
    }
    checker, _ = _make_checker(demo, tmp_path, _success_handler(knowledge=fixture))
    result = checker.check_knowledge()[0]
    assert result.status == demo.FAIL
    assert "fixture" in result.detail


def test_qdrant_missing_or_empty_collection_fails(tmp_path, demo):
    checker, _ = _make_checker(demo, tmp_path, _success_handler(qdrant_points={"landmarks": 148, "knowledge": 0}))
    result = checker.check_qdrant()[0]
    assert result.status == demo.FAIL
    assert "knowledge" in result.detail and "vide" in result.detail

    def handler(method, url, body, headers):
        parsed = urlsplit(url)
        if parsed.path == "/collections":
            return {"result": {"collections": [{"name": "landmarks"}]}}
        return {"result": {"points_count": 148}}

    checker_missing, _ = _make_checker(demo, tmp_path, handler)
    missing = checker_missing.check_qdrant()[0]
    assert missing.status == demo.FAIL
    assert "knowledge" in missing.detail and "absentes" in missing.detail


def test_demo_account_login_401_points_to_seed_script(tmp_path, demo):
    def handler(method, url, body, headers):
        return demo.HttpResponse(401, b'{"detail":"Email ou mot de passe incorrect."}', {})

    checker, _ = _make_checker(demo, tmp_path, handler)
    result = checker.check_demo_account()[0]
    assert result.status == demo.FAIL
    assert "seed_db.py" in result.detail


def test_demo_account_requires_two_seeded_itineraries(tmp_path, demo):
    checker, _ = _make_checker(
        demo,
        tmp_path,
        _success_handler(itineraries=[{"id": 1, "title": "Marrakech historique et palais (1 jour)"}]),
    )
    result = checker.check_demo_account()[0]
    assert result.status == demo.FAIL
    assert "en attendre 2" in result.detail


def test_webrtc_offer_error_and_skip(tmp_path, demo):
    def handler(method, url, body, headers):
        return {"error": "Internal server error"}

    checker, _ = _make_checker(demo, tmp_path, handler)
    result = checker.check_webrtc()[0]
    assert result.status == demo.FAIL
    assert "Internal server error" in result.detail

    skipped, _ = _make_checker(demo, tmp_path, handler, use_webrtc=False)
    skipped_result = skipped.check_webrtc()[0]
    assert skipped_result.status == demo.INFO
    assert demo.has_failures([skipped_result]) is False


def test_webrtc_answer_without_audio_fails(tmp_path, demo):
    def handler(method, url, body, headers):
        return {"sdp": "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n", "type": "answer", "pc_id": "pc-1"}

    checker, _ = _make_checker(demo, tmp_path, handler)
    result = checker.check_webrtc()[0]
    assert result.status == demo.FAIL
    assert "audio" in result.detail


def test_main_returns_1_when_checks_fail(tmp_path, demo, capsys):
    # Services injoignables (port 1) : aucun controle ne doit passer et le script renvoie 1.
    env = _write_env(tmp_path)
    code = demo.main(
        [
            "--env-file",
            str(env),
            "--backend-url",
            "http://127.0.0.1:1",
            "--frontend-url",
            "http://127.0.0.1:1",
            "--qdrant-url",
            "http://127.0.0.1:1",
            "--timeout",
            "0.2",
            "--skip-webrtc",
        ]
    )
    out = capsys.readouterr().out

    assert code == 1
    assert "Verdict : NO-GO" in out
    assert "Verdict : GO" not in out
