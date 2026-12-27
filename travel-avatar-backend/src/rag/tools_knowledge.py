import uuid

from langchain_core.tools import tool

from src.knowledge.destination import active_destinations, destinations_in
from src.pipeline.tool_events import register_tool_event

NO_RESULT = "NO_RESULT"
_retriever = None  # injecté au démarrage par set_retriever


def set_retriever(retriever):
    global _retriever
    _retriever = retriever


@tool(response_format="content_and_artifact")
def search_knowledge(query: str, landmark_id: str | None = None, city_id: str | None = None) -> tuple[str, dict]:
    """Cherche dans le corpus culturel sourcé. À utiliser AVANT d'affirmer un fait."""
    if _retriever is None:
        raise RuntimeError("Retriever non initialisé : appeler set_retriever() au démarrage")
    destinations = active_destinations.get()
    destinations = destinations or destinations_in(query) or destinations_in(city_id or "")
    city_filter = destinations[0] if len(destinations) == 1 else destinations or city_id
    if destinations and not set(destinations).issubset(destinations_in(query)):
        query = f"{', '.join(destinations)}: {query}"
    passages = _retriever.search(query, landmark_id=landmark_id, city_id=city_filter)
    if not passages:
        return NO_RESULT, {}
    items = [
        {"n": n, "title": p.title, "source_url": p.source_url,
         "license": p.license, "lang": p.lang, "snippet": p.text[:200]}
        for n, p in enumerate(passages, 1)
    ]
    return _retriever.to_context(passages), {"items": items}


def _sources_handler(result):
    items = result.get("items") if isinstance(result, dict) else None
    if not items:
        return []
    return [{"type": "sources", "answer_id": f"ans-{uuid.uuid4().hex[:8]}", "items": items}]


register_tool_event("search_knowledge", _sources_handler)


def get_knowledge_tools() -> list:
    return [search_knowledge]
