# Architecture

Ce document décrit l'architecture **réellement implémentée** dans le dépôt à l'issue du
projet. Il complète [CONTRACTS.md](CONTRACTS.md) (contrats gelés entre modules),
[DEMO.md](DEMO.md) (kit de démonstration), [m1-vision.md](m1-vision.md) et les rapports
d'évaluation dans `docs/evaluation/`.

## 1. Vue d'ensemble

```text
                         Navigateur / application Expo (web, mobile)
                         ┌───────────────────────────────────────────┐
                         │ Écrans : Connexion, Accueil, Explorer,     │
                         │ Sauvegardés, Profil                       │
                         │ WebRTCAvatarView + GuideAvatar (3D local) │
                         │ LeafletMap (OSM) + panneau d'étapes       │
                         └───────────────┬───────────────────────────┘
                 REST (JWT, JSON)        │        WebRTC (audio/vidéo + data channel)
                                         ▼
                         ┌───────────────────────────────────────────┐
                         │ FastAPI :3001  (src/main.py)              │
                         │  REST M1/M2/M3 + auth/profil/itinéraires  │
                         │  POST /offer, GET /health (WebRTC)        │
                         │  Pipecat + LangGraph + observabilité      │
                         └──┬────────┬────────┬────────┬────────┬────┘
                            │        │        │        │        │
                   Qdrant 6333    SQLite   Groq   Cartesia   Tavus (optionnel)
                   landmarks      users    LLM    STT/TTS    avatar vidéo
                   knowledge      itineraires, session_logs, checkpoints
                                  Tavus/Serper/Google Maps/Google Places (outils agent)
```

Trois services Docker (`docker-compose.yml`) : `qdrant`, `backend` (port 3001) et `frontend`
(nginx, port 8080, build Expo web). Le frontend est une application Expo Router / React Native
exportée pour le web ; le même code source cible le mobile.

## 2. Modules et responsabilités

### M1 — Vision et reconnaissance de lieux (`src/vision/`)

- **Rôle** : à partir d'une photo, rendre l'un des trois statuts `recognized`, `uncertain` ou
  `unknown`, sans inventer de lieu.
- **Fichiers** : `embedder.py` (OpenCLIP ViT-B-32), `index.py` (index Qdrant des photos de
  référence), `recognizer.py` (score photo + texte), `abstention.py` (seuils), `registry.py`
  (catalogue), `prompts.py`, `schemas.py`.
- **Données** : `data/landmarks/` — 37 lieux (31 monuments, 5 villes, 1 site naturel),
  148 photos de référence sous licence libre (`SOURCES.csv`, `LICENSES.md`), 368 photos de test
  de lieux connus et 54 hors liste, seuils `thresholds.json` (`hi` 0,4503, `lo` 0,3985,
  écart 0,03).
- **API** : `POST /api/landmark/identify` (image brute JPEG/PNG/WebP ou JSON base64 ; 400, 413,
  415), `GET /api/landmark`, `GET /api/landmark/{id}`.
- **Pipeline** : `src/pipeline/landmark_handler.py` reçoit l'image assemblée, reconnaît le lieu,
  renseigne `session.landmark` et émet `landmark_result`. Les phrases parlées du handler sont
  encore provisoires (voir limites).
- **Évaluation** : `evaluation/vision/` — Top-1 54,9 %, Top-3 75,0 %, Top-5 81,2 % ;
  0 % de reconnaissance à tort des photos hors liste (13 % incertaines, 87 % rejetées) ;
  latence médiane 120–230 ms sur CPU. Détail dans [m1-vision.md](m1-vision.md).

### M2 — Corpus, RAG, dialogue et multilinguisme (`src/knowledge/`, `src/rag/`)

- **Rôle** : répondre à partir d'un corpus touristique sourcé et citer les documents ; détecter
  la langue et soutenir le français, l'anglais et l'arabe.
- **Corpus** : `data/corpus/sources.csv` (110 documents : 39 fr, 38 en, 33 ar, Wikipédia et
  Wikivoyage avec `source_url`, licence, langue, date de récupération) et
  `data/corpus/qa_gold.jsonl` (50 questions dont 10 pièges).
- **Indexation** : `scripts/ingest_corpus.py`, `knowledge/loader.py`, `chunking.py`,
  `embeddings.py` (`intfloat/multilingual-e5-small`), `store.py` (collection Qdrant
  `knowledge`, 2 635 passages), `retriever.py`, `schemas.py`.
- **Agent** : `src/rag/graph.py` (LangGraph), prompts `src/rag/prompts/{base,fr,en,ar,hints}.py`,
  outils chargés par `tools_registry.py` : recherche web Serper (`tools.py`), géocodage Google
  (`tools.py`), `search_knowledge` (`tools_knowledge.py`), `plan_itinerary` et `find_places`
  (`tools_itinerary.py`).
- **Seuil de refus** : le meilleur passage doit atteindre 0,869 (`RETRIEVAL_MIN_SCORE`) ; sinon
  aucun passage n'est transmis et l'agent répond qu'il ne sait pas.
- **Langue** : `knowledge/lang.py` détecte la langue du message et porte les profils STT/TTS et
  voix Cartesia ; `pipeline/langgraph_processor.py` met à jour la session, choisit le prompt et
  publie les messages `stt_*`, `llm_*` ; `pipeline/text_cleaner.py` nettoie le texte pour le TTS.
- **API** : `GET /api/knowledge/search?q=&lang=&landmark_id=&k=`, `GET /api/knowledge/sources`.
- **Évaluation** : [evaluation/rag.md](evaluation/rag.md) — 38/40 réponses correctes
  (95 %), 9/10 pièges refusés, fidélité 40/40, citation du bon document 32/38.

### M3 — Itinéraires et visite guidée (`src/planner/`)

- **Rôle** : calculer un itinéraire déterministe sous contraintes et synchroniser la narration
  des étapes avec la carte.
- **Catalogue** : `data/planner/pois.json` (60 lieux dans 6 villes : Casablanca,
  Chefchaouen, Fès, Marrakech, Meknès, Rabat), `cities.json`, `intercity.json` (matrice
  interurbaine), `README.md`, `SOURCES-M3.md`.
- **Moteur** : `models.py` (schéma `Preferences`, `Itinerary`), `poi_repository.py`,
  `scoring.py`, `distance.py` (Haversine, option OSRM), `intercity.py`, `accessibility.py`,
  `solver.py`, `itinerary_service.py`, `narration.py`.
- **Outils agent** : `plan_itinerary` (lit ou complète les préférences de session, renvoie
  `itinerary_data`) et `find_places` (catalogue local puis Google Places).
- **Pipeline** : `src/pipeline/itinerary_narrator.py` pilote la visite guidée à partir de
  `itinerary_data` et des `step_control` (suivant, précédent, répéter, aller à) ; émet
  `step_focus` puis `step_done`.
- **API** : `POST /api/itinerary?start_date=`, `GET /api/pois`, `GET /api/route`.
- **Évaluation** : [evaluation/planner.md](evaluation/planner.md) — 43 visites sur 10 scénarios,
  0 violation des contraintes dures, 783 minutes de trajet contre 937 (ordre alphabétique) et
  925 (ordre LLM), soit −16,44 % et −15,35 %.
- **Données semées** : `scripts/seed_db.py` calcule et enregistre deux itinéraires
  (Marrakech 1 jour, Fès 2 jours) via le même moteur.

### M4 — Interface, carte, avatar et expérience guide (`travel-avatar-frontend/`)

- **Structure** : Expo Router (`app/`) avec `_layout.tsx`, `index.tsx`, écrans d'authentification
  (`login.tsx`, `register.tsx`) et écrans protégés (`home.tsx`, `map.tsx`, `saved.tsx`,
  `profil.tsx`).
- **Composants clés** : `WebRTCAvatarView.tsx` (flux vidéo Tavus ou `GuideAvatar` 3D local,
  bascule 3D/vidéo), `Avatar3D*.tsx` et `GuideAvatar.tsx` (modèle 3D et animations
  procédurales), `ChatInterface.tsx` (sous-titres, sources, envoi d'images),
  `LeafletMap.web.tsx` / `.native.tsx` et `LeafletMap.tsx` (carte OSM, tracé GeoJSON, marqueurs
  d'étapes), `ItineraryPanel.tsx`, `PreferencesModal.tsx` (formulaire de préférences validé),
  `TourControlBar.tsx`, `LandmarkResultCard.tsx` (statut, candidats, sans pourcentage),
  `AlertProvider.tsx`.
- **Services et état** : `webrtcService.ts` (offre SDP, data channel, envoi d'image par
  `image_chunk`), `api.ts` (axios + JWT), `authService.ts`, `userApi.ts` (profil et
  itinéraires sauvegardés), `guideApi.ts`, `ttsService.ts` (repli de synthèse navigateur) ;
  stores Zustand `authStore`, `homeStore`, `guideStore`, `themeStore`.
- **Synchronisation carte/voix** : `useWebRTCAvatar.ts` et `webrtcMessageHandler.ts`
  dispatchent `landmark_result`, `sources`, `itinerary_data`, `step_focus`, `step_done`,
  `geocode_data`, `stt_*`, `llm_*` ; `PreferencesModal` envoie `preferences` si la session est
  active et génère l'itinéraire via REST ; `map.tsx` distingue un itinéraire REST (aperçu
  local au clic) d'un itinéraire WebRTC (envoi de `step_control`).
- **Multilingue** : `src/i18n/locales/{fr,en,ar}.json`, RTL de l'interface web pour l'arabe
  (`applyDocumentDirection`), libellés d'étapes et de sources.
- **Déploiement web** : `Dockerfile` (build Expo web avec `EXPO_PUBLIC_API_BASE_URL`) et
  `nginx.conf` (port 80 dans le conteneur, publié sur 8080).
- **Tests** : tests frontend (`travel-avatar-frontend/tests/`, scripts Node de vérification des
  intégrations phase 5, carte, guide et préférences).

### M5 — Plateforme, qualité et intégration (`travel-avatar-backend/src/{api,db,security,...}`, scripts, Docker, CI)

- **API et services** : `main.py` (lifespan : base, recognizer, retriever, planner,
  checkpointer, `BotRunner`), `routers/webrtc.py` (`POST /offer`, `GET /health`),
  `api/{landmark,knowledge,itinerary,auth,users,itineraries}.py`, `api/_fixtures.py` (stubs
  `MOCK_MODULES` pour le développement hors modules réels), `api/deps.py`.
- **Authentification et données** : SQLite via SQLAlchemy (`db/session.py`, `db/models.py`,
  `db/repositories.py`) : `users`, `itineraries`, `favorites`, `session_logs` ; mots de passe
  hachés (`security/passwords.py`), JWT accès/rafraîchissement (`security/jwt.py`),
  limitation de débit (`security/rate_limit.py`), validation des images
  (`security/uploads.py`). Mémoire de conversation persistante via checkpointer SQLite
  (`db/checkpointer.py`).
- **Pipeline temps réel** : `pipeline/runner.py` (`BotRunner`), `service_factory.py`
  (STT/TTS Cartesia, LLM Groq, avatar Tavus optionnel), `session_router.py`,
  `session_context.py`, `image_assembler.py` (réassemblage par session et par image),
  `tool_events.py`, `connection_manager.py`, `stt_forwared.py`.
- **Observabilité** : `observability/latency.py` (mesures par tour : STT, premier LLM, TTS,
  vidéo, persistance dans `session_logs.latency_json` et envoi LangSmith optionnel) ;
  `evaluation/latency/` et [evaluation/latency.md](evaluation/latency.md).
- **Exploitation et démo** : `Dockerfile` (Python 3.12, uv, utilisateur non root,
  PyTorch CPU), `scripts/entrypoint.sh` (attente Qdrant, construction des index vides si les
  scripts existent, lancement du serveur), `docker-compose.yml` (Qdrant, backend, frontend,
  healthchecks, volumes), `.env.example` racine, `scripts/seed_db.py`,
  `scripts/demo_check.py`, [DEMO.md](DEMO.md).
- **Qualité** : `.github/workflows/ci.yml` (ruff + pytest hors tests lents, eslint + typecheck
  frontend avec `continue-on-error` sur des erreurs préexistantes, build Docker et
  `docker compose config`), tests pytest `tests/` (~295 tests rapides au 28 décembre 2026),
  `docs/CONTRACTS.md` et fixtures testées par `tests/test_fixtures_contract.py`.

## 3. Contrats et flux de données

### 3.1 REST

| Endpoint | Module | Remarque |
|---|---|---|
| `POST /api/landmark/identify` | M1 | image brute ou JSON base64, `lang`, `image_id` |
| `GET /api/landmark`, `GET /api/landmark/{id}` | M1 | catalogue des 37 lieux |
| `GET /api/knowledge/search` | M2 | passages sourcés ; pas de champ `answer_id` en mode réel |
| `GET /api/knowledge/sources` | M2 | bibliographie du corpus |
| `POST /api/itinerary` | M3 | `Preferences` → `ItineraryData` ; `start_date` en query |
| `GET /api/pois`, `GET /api/route` | M3 | lieux et tracé GeoJSON |
| `POST /auth/register`, `/auth/login`, `/auth/refresh` | M5 | JWT |
| `GET/PATCH /me` | M5 | profil réel, statistiques calculées |
| `GET/POST/DELETE /itineraries` | M5 | itinéraires sauvegardés par utilisateur |
| `POST /offer`, `GET /health` | M5/WebRTC | poignée de main SDP, état du serveur |

Le détail des schémas est dans [CONTRACTS.md](CONTRACTS.md) et fait foi dans
`src/pipeline/messages.py` / `src/types/messages.ts`.

### 3.2 Data channel WebRTC

Le client ouvre une `RTCPeerConnection` avec le data channel `images`, envoie `POST /offer`
(SDP + langue + participant), et reçoit en réponse le SDP du serveur (ou `{"error": ...}` avec
un code HTTP 200). Messages échangés :

- client → serveur : `image_chunk` (photo découpée en morceaux), `preferences`, `step_control` ;
- serveur → client : `stt_interim`, `stt_final`, `llm_chunk`, `llm_complete`, `geocode_data`,
  `landmark_result`, `sources`, `itinerary_data`, `step_focus`, `step_done`.

Un type inconnu est ignoré côté client ; tous les index d'étapes et de jours commencent à 0.

### 3.3 Tour de parole

```text
Audio utilisateur
  → WebRTC / Pipecat (VAD Silero)
  → STT Cartesia → transcription
  → agent LangGraph : prompt de langue + outils (search_knowledge, plan_itinerary,
    find_places, recherche web Serper, géocodage Google)
       ├─ réponse texte → TTS Cartesia → flux audio (+ vidéo Tavus si activée)
       ├─ événements d'outils → messages data channel (sources, itinerary_data…)
       └─ plan_itinerary → ItineraryNarrator → step_focus / step_done + commentaire parlé
```

Les mesures de latence par tour sont collectées par `LatencyObserver` branché sur la tâche de
pipeline, sans bloquer le flux d'images ou d'audio.

## 4. Données et stockage

| Donnée | Emplacement | Remarque |
|---|---|---|
| Lieux et photos M1 | `travel-avatar-backend/data/landmarks/` | 37 lieux, 148 références, jeux d'évaluation suivis par Git |
| Corpus M2 | `travel-avatar-backend/data/corpus/` | `sources.csv`, `qa_gold.jsonl` |
| Catalogue M3 | `travel-avatar-backend/data/planner/` | 60 POI, 6 villes, matrice interurbaine |
| Index vectoriels | Qdrant (`landmarks`, `knowledge`) | volume Docker `qdrant_storage` ; reconstruits par l'entrypoint s'ils sont vides |
| Base applicative | SQLite (`DATABASE_URL`, `/app/data/app.db` en Docker) | volume Docker `data` |
| Fixtures de contrat | `docs/fixtures/` | montées dans le conteneur backend (`FIXTURES_DIR`) |
| Évaluations | `travel-avatar-backend/evaluation/` | vision, planner, rag, latency |

## 5. Déploiement Docker

1. `qdrant` démarre et expose 6333/6334 avec healthcheck.
2. `backend` attend Qdrant ; `scripts/entrypoint.sh` vérifie `landmarks` et `knowledge` et
   lance `scripts/build_landmark_index.py` (téléchargement CLIP au premier lancement, cache
   dans `/app/data/.cache`) et `scripts/ingest_corpus.py` si une collection est vide, puis
   démarre `python -m src.main`. Le healthcheck appelle `/health` (délai de démarrage 180 s).
3. `frontend` est un build statique Expo web servi par nginx sur le port 80 (publié sur 8080)
   avec `EXPO_PUBLIC_API_BASE_URL=http://localhost:3001`.

Variables importantes (`.env` racine, voir `.env.example`) : clés Groq, Cartesia, Serper,
Google Maps, Tavus (requise seulement si `AVATAR_VIDEO_ENABLED=true`), `MOCK_MODULES=` vide
pour la démo réelle, `JWT_SECRET`, `DATABASE_URL`, `QDRANT_URL`, `CORS_ORIGINS`,
`MAX_UPLOAD_MB`, limites de débit, ports publiés. `MOCK_MODULES` utilise
`${MOCK_MODULES-landmark,knowledge,itinerary}` dans Compose afin qu'une valeur vide dans
`.env` désactive réellement les fixtures.

## 6. Limites et points d'attention

- **Reconnaissance M1** : prudente par construction ; beaucoup de photos connues sont classées
  `uncertain` (57 %) et les monuments qui se ressemblent (médersas, portes) se confondent. Les
  photos de test viennent de Wikimedia Commons ; des photos de téléphone peuvent différer.
  Les seuils et le poids du texte ont été choisis sur le jeu de test.
- **RAG M2** : seuil 0,869 calibré et évalué sur les mêmes 50 questions (optimiste par
  construction) ; juge identique au générateur ; run final mêlant `gpt-oss-120b` et
  `gpt-oss-20b` pour cause de quota Groq ; 2 refus à tort et 1 piège accepté connus.
  L'évaluation est écrite : elle ne couvre pas le STT/TTS ni la conversation WebRTC complète.
- **Multilingue** : la détection automatique met à jour la session, le prompt, les indices et
  le nettoyage TTS, mais les services STT/TTS sont créés à la connexion ; une conversation
  commencée en français garde la voix française si l'utilisateur change de langue en cours de
  session (le client se reconnecte au changement de langue de l'interface). La voix arabe a
  été vérifiée par un appel direct à l'API Cartesia, sans écoute humaine complète ; les phrases
  arabes doivent être relues par un locuteur natif.
- **Itinéraire M3** : durées de visite et trajets sont des estimations (Haversine + matrice
  interurbaine, pas de calcul d'itinéraire routier réel par défaut) ; le scénario
  d'accessibilité stricte reste vide ; un intérêt sur deux est couvert dans l'évaluation.
- **Avatar** : la vidéo Tavus fait du lip-sync mais pas de gestes ; le `GuideAvatar` 3D local
  s'anime avec la parole et pointe vers la carte, sans lip-sync vidéo. `AVATAR_VIDEO_ENABLED=false`
  permet une démo audio + 3D sans clé Tavus.
- **Plateforme M5** : SQLite et un seul processus backend conviennent à une démonstration, pas
  à une montée en charge ; les tests de latence publiés proviennent d'horodatages simulés et
  valident l'instrumentation, pas les fournisseurs réels ; le typecheck frontend CI reste en
  `continue-on-error` sur des erreurs préexistantes.
- **Comptes et secrets** : `.env`, `.idea/`, secrets et identifiants réels ne sont jamais
  commités ; les clés factices de `tests/conftest.py` et `scripts/seed_db.py` ne servent qu'aux
  tests ou à l'import hors ligne.
