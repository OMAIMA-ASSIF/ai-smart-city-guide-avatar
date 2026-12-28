from langchain.agents import create_agent
from langchain.agents.middleware import dynamic_prompt, wrap_tool_call
from langchain_core.messages import HumanMessage, ToolMessage
from langchain_groq import ChatGroq
from langgraph.checkpoint.memory import InMemorySaver

from src.config import config
from src.knowledge.lang import detect_message_language
from src.rag.prompts import get_prompt
from src.rag.tools_registry import get_all_tools


@wrap_tool_call
async def handle_tool_errors(request, handler):
    try:
        return await handler(request)
    except Exception as e:
        # Return error as message instead of blocking
        return ToolMessage(
            content=f"Tool error: {str(e)}. Please try a different approach.",
            tool_call_id=request.tool_call["id"],
        )

llm = ChatGroq(
    model_name=getattr(config, "LLM_MODEL", "openai/gpt-oss-120b"),
    temperature=getattr(config, "LLM_TEMPERATURE", 0.3),
    streaming=True,
    api_key=config.GROQ_API_KEY,
    reasoning_effort="medium",
)


def _content_text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            block if isinstance(block, str)
            else str(block.get("text", "")) if isinstance(block, dict) and block.get("type") == "text"
            else ""
            for block in content
        )
    return ""


def make_language_prompt(default_language: str = "en"):
    """Prompt dynamique (M2) : choisit fr/en/ar selon le dernier message utilisateur."""
    @dynamic_prompt
    def language_prompt(request) -> str:
        last = next(
            (m for m in reversed(request.messages) if isinstance(m, HumanMessage)),
            None,
        )
        text = _content_text(last.content) if last is not None else ""
        lang = detect_message_language(text, default=default_language)
        return get_prompt(lang)
    return language_prompt


def create_workflow_graph(language: str = "en", checkpointer=None):
    """Cree l'agent pour une langue. `checkpointer` vient de db/checkpointer.py (M5)."""
    tools = get_all_tools()
    system_prompt = get_prompt(language)
    # Repli en memoire pour les essais hors serveur ; main.py fournit le saver SQLite.
    if checkpointer is None:
        checkpointer = InMemorySaver()
    return create_agent(
        model=llm,
        tools=tools,
        system_prompt=system_prompt,
        checkpointer=checkpointer,
        middleware=[make_language_prompt(language), handle_tool_errors],
    )
