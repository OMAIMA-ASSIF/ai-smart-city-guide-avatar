"""Routers REST de l'application. main.py inclut automatiquement tout ce qui est dans ROUTERS."""

from . import itinerary, knowledge, landmark

ROUTERS = [
    landmark.router,  # M1 (stub au sprint 0)
    knowledge.router,  # M2 (stub au sprint 0)
    itinerary.router,  # M3 (stub au sprint 0)
    # auth.router, users.router, itineraries.router  -> M5, sprint 1 (a ajouter ici)
]
