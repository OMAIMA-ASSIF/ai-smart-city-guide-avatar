"""Routers REST de l'application. main.py inclut automatiquement tout ce qui est dans ROUTERS."""

from . import auth, itineraries, itinerary, knowledge, landmark, users

ROUTERS = [
    landmark.router,  # M1 (stub au sprint 0)
    knowledge.router,  # M2 (stub au sprint 0)
    itinerary.router,  # M3 (stub au sprint 0)
    auth.router,  # M5
    users.router,  # M5
    itineraries.router,  # M5
]
