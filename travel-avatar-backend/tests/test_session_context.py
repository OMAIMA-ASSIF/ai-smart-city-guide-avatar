from src.pipeline.session_context import SessionContext, SessionStore


def test_hint_depends_on_status():
    s = SessionContext(session_id="s")
    assert s.landmark_hint() is None
    s.landmark = {"status": "recognized", "landmark": {"name": "Koutoubia", "city": "Marrakech"}, "top_k": []}
    assert "Koutoubia" in s.landmark_hint()
    s.landmark = {"status": "uncertain", "landmark": None, "top_k": [{"name": "A"}, {"name": "B"}]}
    assert "A, B" in s.landmark_hint()
    s.landmark = {"status": "unknown", "landmark": None, "top_k": []}
    assert "could not be identified" in s.landmark_hint()


def test_store_get_or_create_and_remove():
    store = SessionStore()
    a = store.get_or_create("x", language="fr")
    assert store.get_or_create("x") is a and a.language == "fr"
    store.remove("x")
    assert store.get("x") is None and len(store) == 0
