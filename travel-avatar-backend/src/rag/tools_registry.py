"""Liste des outils de l'agent. graph.py n'appelle plus que get_all_tools().

Convention pour ajouter un module d'outils (M2, M3...) : creer un fichier `tools_xxx.py`
qui expose `get_xxx_tools() -> list` ; il est charge ici automatiquement s'il existe.
Un module absent est ignore ; un module present mais casse est signale sans couper l'agent.
"""

from __future__ import annotations

from importlib import import_module

from loguru import logger

# (module, fonction) -> ajoutes automatiquement quand le fichier existe
OPTIONAL_TOOL_MODULES = [
    ("src.rag.tools_knowledge", "get_knowledge_tools"),  # M2 : search_knowledge
    ("src.rag.tools_itinerary", "get_itinerary_tools"),  # M3 : plan_itinerary, find_places
]


def get_all_tools() -> list:
    from src.rag.tools import geocode_locations, get_search_tools

    tools = list(get_search_tools())
    tools.append(geocode_locations)

    for module_name, getter_name in OPTIONAL_TOOL_MODULES:
        try:
            module = import_module(module_name)
        except ModuleNotFoundError as exc:
            if exc.name == module_name:  # le fichier n'existe pas encore : normal
                continue
            logger.error(f"{module_name} : dependance manquante ({exc.name})")
            continue
        except Exception as exc:
            logger.error(f"{module_name} : erreur a l'import ({exc})")
            continue
        try:
            tools.extend(getattr(module, getter_name)())
        except Exception as exc:
            logger.error(f"{module_name}.{getter_name} en erreur : {exc}")
    return tools
