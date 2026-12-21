import uuid

from langchain_core.tools import tool

from src.pipeline.tool_events import register_tool_event

NO_RESULT = "NO_RESULT"
_retriever = None  # injecté au démarrage par set_retriever
_pending_sources: dict[str, list[dict]] = {}


def set_retriever(retriever):
    global _retriever
    _retriever = retriever


@tool
def search_knowledge(query: str, landmark_id: str | None = None, city_id: str | None = None) -> str:
    """Cherche dans le corpus culturel sourcé. À utiliser AVANT d'affirmer un fait."""
    if _retriever is None:
        raise RuntimeError("Retriever non initialisé : appeler set_retriever() au démarrage")
    passages = _retriever.search(query, landmark_id=landmark_id, city_id=city_id)
    if not passages:
        return NO_RESULT
    context = _retriever.to_context(passages)
    _pending_sources[context] = [
        {"n": n, "title": p.title, "source_url": p.source_url,
         "license": p.license, "lang": p.lang, "snippet": p.text[:200]}
        for n, p in enumerate(passages, 1)
    ]
    return context


def _sources_handler(result):
    items = _pending_sources.pop(result, None)
    if not items:
        return []
    return [{"type": "sources", "answer_id": f"ans-{uuid.uuid4().hex[:8]}", "items": items}]


register_tool_event("search_knowledge", _sources_handler)


def get_knowledge_tools() -> list:
    return [search_knowledge]