# Contributions individuelles

| Membre | Responsabilité | Fichiers de la base repris | Livrables créés | Preuves |
|---|---|---|---|---|
| M3 — Youssef FALAG | Calculer les itinéraires selon les préférences du visiteur et synchroniser les étapes de la visite guidée. | [Contrats de messages](../travel-avatar-backend/src/pipeline/messages.py) et [routes d’itinéraire](../travel-avatar-backend/src/api/itinerary.py). | [Catalogue de 60 lieux dans 6 villes](../travel-avatar-backend/data/planner/README.md), [modèles, distances, solveur et service multi-villes](../travel-avatar-backend/src/planner/), [outils de l’agent](../travel-avatar-backend/src/rag/tools_itinerary.py), [narrateur](../travel-avatar-backend/src/pipeline/itinerary_narrator.py), [types](../travel-avatar-frontend/src/types/itinerary.ts) et [traductions FR, EN et AR](../travel-avatar-frontend/src/i18n/locales/). | [45 tests M3 réussis](../travel-avatar-backend/tests/planner/), [évaluation reproductible](evaluation/planner.md) et [mesures du 22 décembre 2026](../travel-avatar-backend/evaluation/planner/results/2026-12-22/scenarios.csv). |

## M3 — Résultats et limites

Sur dix scénarios, M3 programme 43 visites sur 13 des 14 journées sans violation détectée des contraintes dures. Pour les mêmes lieux par jour, les trajets cumulés représentent 783 minutes avec M3, 937 avec l’ordre alphabétique et 925 avec le LLM. Les deux ordres de référence dépassent le budget sur deux scénarios. La relecture hors ligne reproduit toutes les mesures fonctionnelles.

Le scénario sans marches reste vide et un intérêt sur deux est satisfait. Les tests couvrent la synchronisation des étapes avec les signaux Pipecat. La démonstration WebRTC avec un avatar réel et les deux relectures de PR restent à documenter.
