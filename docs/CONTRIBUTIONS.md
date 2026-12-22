# Contributions individuelles

| Membre | Responsabilité | Fichiers de la base repris | Livrables créés | Preuves |
|---|---|---|---|---|
| M3 | Calculer un itinéraire selon les préférences du visiteur et synchroniser ses étapes avec la visite guidée. | [Contrats de messages](../travel-avatar-backend/src/pipeline/messages.py), [routes d’itinéraire](../travel-avatar-backend/src/api/itinerary.py), [graphe de l’agent](../travel-avatar-backend/src/rag/graph.py) et [réception WebRTC](../travel-avatar-frontend/src/hooks/useWebRTCAvatar.ts). | [Catalogue de 60 lieux dans 6 villes](../travel-avatar-backend/data/planner/README.md), [modèles, distances, solveur et service multi-villes](../travel-avatar-backend/src/planner/), [outils de l’agent](../travel-avatar-backend/src/rag/tools_itinerary.py) et [narrateur](../travel-avatar-backend/src/pipeline/itinerary_narrator.py). | [Tests M3](../travel-avatar-backend/tests/planner/), [évaluation reproductible](evaluation/planner.md) et [mesures par scénario](../travel-avatar-backend/evaluation/planner/results/2026-12-21/scenarios.csv). |

Sur les dix scénarios évalués, M3 programme 26 visites sur 11 des 14 journées. À étapes identiques, le trajet cumulé est estimé à 682 minutes, contre 735 pour l’ordre alphabétique et 734 pour l’ordre proposé par le LLM. Le catalogue ne confirme l’accès sans marches pour aucun lieu ; le scénario qui l’exige retourne donc zéro visite.

La synchronisation de la narration a été vérifiée sur les signaux Pipecat. La démonstration en appel WebRTC avec un avatar réel et les deux relectures de PR d’autres membres restent à documenter.
