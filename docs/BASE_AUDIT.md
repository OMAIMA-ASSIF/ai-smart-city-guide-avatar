## Ce qui a été construit, par rôle

Le détail rédactionnel des contributions M2 et M3 et les limites par module se trouvent dans
[CONTRIBUTIONS.md](CONTRIBUTIONS.md) ; le module M1 est détaillé dans
[m1-vision.md](m1-vision.md).

- **M1 — Vision (Aicha ZEROUAL)** : 37 lieux, 148 photos de référence libres de droits,
  422 photos de test, reconnaisseur CLIP photo + texte, abstention à trois statuts, endpoint
  `/api/landmark/identify`, handler de photo du pipeline, évaluation reproductible
  (Top-1 54,9 %, 0 % de fausses reconnaissances hors liste) et ablation. Preuves :
  `src/vision/`, `data/landmarks/`, `evaluation/vision/`, tests `tests/vision/`.
- **M2 — Corpus, RAG et multilinguisme (Soumia ESSADQUI)** : corpus de 110 documents sourcés,
  2 635 passages indexés dans Qdrant, outil `search_knowledge`, seuil de refus 0,869, prompts
  fr/en/ar, détection de langue, voix et nettoyage TTS, évaluation RAG sur 50 questions
  (38/40 correctes, 9/10 pièges refusés, fidélité 40/40). Preuves : `src/knowledge/`,
  `src/rag/`, `data/corpus/`, `scripts/ingest_corpus.py`, `evaluation/rag/`,
  [evaluation/rag.md](evaluation/rag.md).
- **M3 — Itinéraires et visite guidée (Youssef FALAG)** : catalogue de 60 lieux dans 6 villes,
  modèles de préférences, distance Haversine et matrice interurbaine, solveur sous contraintes,
  service multi-villes, outils `plan_itinerary` et `find_places`, narrateur d'étapes et
  synchronisation `step_focus`/`step_done`/`step_control`, évaluation sur 10 scénarios
  (783 minutes de trajet contre 937 et 925 pour les ordres de référence). Preuves :
  `src/planner/`, `data/planner/`, `src/pipeline/itinerary_narrator.py`,
  `evaluation/planner/`, [evaluation/planner.md](evaluation/planner.md).
- **M4 — Avatar, carte et interface (Ayoub Samy, branche `Member4-AyoubSamy-avatar-guide`,
  PR #29)** : carte Leaflet OSM avec tracé GeoJSON et étapes, écran et formulaire de
  préférences validé, panneau d'itinéraire, barre de contrôle de visite, synchronisation
  voix/carte et distinction itinéraire REST / session WebRTC, avatar 3D local avec animations
  et gestes, bascule 3D/vidéo, carte de résultat de reconnaissance, panneau de sources,
  sous-titres, interface fr/en/ar et RTL, repli de synthèse navigateur. Preuves : commits
  `e529bf2`, `8b0c540`, `1ebfd9a`, `6a3d1df`, `438a7c4`, `d7186f2`, PR #29 ; tests
  `travel-avatar-frontend/tests/`.
- **M5 — Plateforme, qualité et intégration** : contrats gelés `messages.py` / `messages.ts`
  et fixtures, squelette API et `MOCK_MODULES`, authentification JWT et base SQLite,
  itinéraires sauvegardés et durcissement sécurité (CORS, taille et type d'images, limitation
  de débit), checkpointer SQLite, pipeline branché sur les trois modules réels, Docker et
  entrypoint, CI, observabilité des latences, `scripts/seed_db.py`, `scripts/demo_check.py`,
  [DEMO.md](DEMO.md), [ARCHITECTURE.md](ARCHITECTURE.md) et ce document. Preuves : commits
  `7f0d061` à `50edd05`, `17dd44d`, `53139a3`, `afbc7bd`, `81d57b5`, `9b6e05b` ; 295 tests
  rapides et ruff verts.

## État vérifié du dépôt (28 décembre 2026)

- **Tests backend** : `pytest -q -m "not slow"` → 295 réussis, 5 deselectionnés (tests lents
  avec le vrai modèle CLIP) ; `ruff check src tests scripts` → aucune erreur.
- **Contrats gelés** : `tests/test_fixtures_contract.py` et les tests d'API valident les
  messages du data channel et les endpoints REST ; aucune modification de `messages.py` /
  `messages.ts` n'a été nécessaire pour le kit de démo.
- **Kit de démo** : `scripts/seed_db.py` crée de façon idempotente l'utilisateur
  `demo@morocco.travel` et deux itinéraires (Marrakech 1 jour, Fès 2 jours, tous deux avec
  étapes sur chaque jour) ; `scripts/demo_check.py` vérifie la configuration réelle, Qdrant,
  le backend, le frontend, les modules M1/M2/M3, le compte démo et WebRTC, et renvoie `GO`
  ou `NO-GO`.
- **Fixtures** : `MOCK_MODULES` reste utile au développement et aux tests, mais
  `docker-compose.yml` transmet désormais une valeur vide (`MOCK_MODULES=`) telle quelle pour
  que la démonstration réelle désactive bien les trois stubs.
- **Intégration continue** : GitHub Actions exécute ruff + pytest (hors lents), eslint +
  typecheck frontend (typecheck encore en `continue-on-error` sur des erreurs préexistantes)
  et la construction des images Docker.

