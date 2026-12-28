from langchain.agents import create_agent
from langchain.agents.middleware import wrap_tool_call
from langchain_core.messages import ToolMessage
from langchain_groq import ChatGroq
from langgraph.checkpoint.memory import InMemorySaver

from src.config import config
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
        middleware=[handle_tool_errors],
    )
