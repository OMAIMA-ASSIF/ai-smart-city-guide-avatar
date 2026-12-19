"""Pipeline module for voice assistant components.

Imports paresseux : `from src.pipeline.messages import ...` (et les tests) n'ont plus
besoin de charger pipecat, langchain ni la configuration complete. Les noms publics
(BotRunner, ConnectionManager, ...) restent importables comme avant.
"""

from importlib import import_module

_LAZY = {
    "BotRunner": ".runner",
    "ConnectionManager": ".connection_manager",
    "ServiceFactory": ".service_factory",
    "LanggraphProcessor": ".langgraph_processor",
}

__all__ = list(_LAZY)


def __getattr__(name):
    if name in _LAZY:
        return getattr(import_module(_LAZY[name], __name__), name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
