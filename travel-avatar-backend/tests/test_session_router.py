import base64

import pytest

from src.pipeline.session_context import SessionContext
from src.pipeline.session_router import SessionRouter

PAYLOAD = b"\xff\xd8\xff" + b"z" * 100


@pytest.fixture
def session():
    return SessionContext(session_id="s1")


async def test_image_chunks_trigger_on_image_ready(session):
    router, received = SessionRouter(), []

    async def hook(image, sess):
        received.append((image, sess.session_id))

    router.on_image_ready = hook
    b64 = base64.b64encode(PAYLOAD).decode()
    half = len(b64) // 2
    assert await router.route({"type": "image_chunk", "index": 0, "total": 2, "chunk": b64[:half]}, session)
    assert received == []
    await router.route({"type": "image_chunk", "index": 1, "total": 2, "chunk": b64[half:]}, session)
    assert received == [(PAYLOAD, "s1")]


async def test_preferences_update_session(session):
    router = SessionRouter()
    await router.route({"type": "preferences", "city_ids": ["marrakech"], "days": 2, "language": "ar"}, session)
    assert session.preferences["days"] == 2
    assert session.language == "ar"


async def test_invalid_preferences_are_ignored(session):
    router = SessionRouter()
    assert await router.route({"type": "preferences", "city_ids": [], "days": 99}, session)
    assert session.preferences is None


async def test_step_control_goto_updates_index_and_calls_hook(session):
    router, calls = SessionRouter(), []

    async def hook(control, sess):
        calls.append(control.action)

    router.on_step_control = hook
    await router.route({"type": "step_control", "action": "goto", "index": 2}, session)
    assert session.step_index == 2 and calls == ["goto"]


async def test_unknown_type_returns_false(session):
    assert await SessionRouter().route({"type": "stt_final"}, session) is False
