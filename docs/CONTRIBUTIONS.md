# Contributions individuelles

Document consolidé des contributions des 5 membres de l'équipe **Rihla (رحلة)** — Projet F (*AI Smart City Guide Avatar*).

| Membre | Responsabilité | Fichiers de la base repris | Livrables créés | Preuves |
|---|---|---|---|---|
| **M1 — Aicha ZEROUAL** | Vision et reconnaissance de lieux à partir d'une image, évaluation top-1/top-5 et abstention à trois statuts. | `src/rag/monument_classifier.py` (conservé comme référence « avant ») et réception d'images dans le pipeline. | [Catalogue de 37 lieux, 148 photos de référence libres de droits et 422 photos de test](../travel-avatar-backend/data/landmarks/), [module `src/vision/`](../travel-avatar-backend/src/vision/), [endpoint `/api/landmark/identify`](../travel-avatar-backend/src/api/landmark.py), [handler `landmark_handler.py`](../travel-avatar-backend/src/pipeline/landmark_handler.py), [script d'évaluation et ablation](../travel-avatar-backend/evaluation/vision/) et [rapport M1](m1-vision.md). | Top-1 **54,9 %**, Top-3 **75,0 %**, Top-5 **81,2 %**, **0 %** de fausses reconnaissances hors liste (13 % incertaines, 87 % rejetées), 120–230 ms CPU ; 91 tests dans `tests/vision/` (dont 5 lents avec vrai modèle) ; **PR #6 à #12** (`feat/m1-registry`, `feat/m1-embedder-index`, `feat/m1-recognizer`, `feat/m1-api-handler`, `feat/m1-ablation`, `feat/m1-adapter`, `docs/m1-final`). |
| **M2 — Soumia ESSADQUI** | Corpus touristique sourcé, RAG avec citations, outil `search_knowledge`, prompts et réponses en français, anglais et arabe, détection de langue, nettoyage TTS et évaluation RAG. | [Agent LangGraph](../travel-avatar-backend/src/rag/graph.py), [processeur de conversation](../travel-avatar-backend/src/pipeline/langgraph_processor.py), [fabrique STT/TTS](../travel-avatar-backend/src/pipeline/service_factory.py), [configuration](../travel-avatar-backend/src/config.py) et [scénario de démo](../travel-avatar-backend/tests/e2e/test_demo_scenario.py). | [Corpus de 110 documents fr/en/ar](../travel-avatar-backend/data/corpus/sources.csv) et [50 questions de référence](../travel-avatar-backend/data/corpus/qa_gold.jsonl), [chargement, découpage, embeddings, index Qdrant et retriever](../travel-avatar-backend/src/knowledge/), [outil `search_knowledge`](../travel-avatar-backend/src/rag/tools_knowledge.py) et [API](../travel-avatar-backend/src/api/knowledge.py), [prompts et indices fr/en/ar](../travel-avatar-backend/src/rag/prompts/), [profils de langue](../travel-avatar-backend/src/knowledge/lang.py), [phrases parlées](../travel-avatar-backend/src/pipeline/spoken_messages.py), [nettoyage TTS](../travel-avatar-backend/src/pipeline/text_cleaner.py), [ingestion du corpus](../travel-avatar-backend/scripts/ingest_corpus.py), [évaluation RAG](../travel-avatar-backend/evaluation/rag/) et [tests](../travel-avatar-backend/tests/knowledge/). | 45 tests knowledge et nettoyage ([30 tests de langue](../travel-avatar-backend/tests/knowledge/test_lang.py), [5 de nettoyage TTS](../travel-avatar-backend/tests/test_text_cleaner.py)) + 4 tests API knowledge, [9 tests e2e](../travel-avatar-backend/tests/e2e/test_demo_scenario.py), [9 tests d'intégration M5/voix](../travel-avatar-backend/tests/test_tts_voices.py), [évaluation RAG](evaluation/rag.md) (**38/40** correctes, **9/10** pièges refusés, fidélité **40/40**), voix arabe Cartesia vérifiée par API ; **PR #13 à #17, #21, #24, #28, #31, #32** ; relectures des [PR #22](https://github.com/OMAIMA-ASSIF/ai-smart-city-guide-avatar/pull/22#issuecomment-8151080678) et [PR #29](https://github.com/OMAIMA-ASSIF/ai-smart-city-guide-avatar/pull/29#issuecomment-8151090137). |
| **M3 — Youssef FALAG** | Calculer les itinéraires selon les préférences du visiteur et synchroniser les étapes de la visite guidée. | [Contrats de messages](../travel-avatar-backend/src/pipeline/messages.py) et [routes d'itinéraire](../travel-avatar-backend/src/api/itinerary.py). | [Catalogue de 60 lieux dans 6 villes](../travel-avatar-backend/data/planner/README.md), [modèles, distances, solveur et service multi-villes](../travel-avatar-backend/src/planner/), [outils de l'agent](../travel-avatar-backend/src/rag/tools_itinerary.py), [narrateur](../travel-avatar-backend/src/pipeline/itinerary_narrator.py), [types](../travel-avatar-frontend/src/types/itinerary.ts) et [traductions FR, EN et AR](../travel-avatar-frontend/src/i18n/locales/). | [45 tests M3](../travel-avatar-backend/tests/planner/), [évaluation reproductible](evaluation/planner.md) (**43 visites**, **783 min** vs 937 alphabétique / 925 LLM, 0 violation dure) et [mesures du 22 décembre 2026](../travel-avatar-backend/evaluation/planner/results/2026-12-22/scenarios.csv) ; **PR #18, #19, #20, #22**. |
| **M4 — Ayoub Samy** | Avatar 3D, carte interactive synchronisée avec la voix, préférences, sources, sous-titres et interface multilingue (fr/en/ar, RTL). | `app/(protected)/home.tsx`, `map.tsx`, `LeafletMap.*`, `WebRTCAvatarView.tsx`, `Avatar3D.tsx`, `useWebRTCAvatar.ts`, `webrtcService.ts`, `i18n/`. | Carte Leaflet OSM avec tracé GeoJSON et marqueurs numérotés, `PreferencesModal` validé, `ItineraryPanel`, `TourControlBar`, synchronisation `step_focus`/`step_done`/`step_control` et distinction aperçu REST vs visite WebRTC, `GuideAvatar` 3D animé + bascule 3D/vidéo, `LandmarkResultCard` (sans pourcentage), panneau de sources, sous-titres, RTL arabe (`applyDocumentDirection`), repli synthèse navigateur. | Tests frontend (`travel-avatar-frontend/tests/`), **PR #29** (`Member4-AyoubSamy-avatar-guide`), commits `284edc1`, `9455cf0`, `b1e052a`, `bfcfbdc` (et série d'intégration carte/guide/3D). |
| **M5 — Omaima ASSIF** | Plateforme, contrats S0, authentification et base utilisateurs, Docker, CI, intégration pipeline, tests E2E, observabilité des latences, sécurité, kit de démonstration, branding Rihla et version finale `v1.0`. | `src/main.py`, `src/config.py`, `pyproject.toml`, `compose.yml`, `Dockerfile`, `.env.example`, `src/pipeline/runner.py`, `service_factory.py`, `langgraph_processor.py`, `services/{authService,api}.ts`, `app/(auth)/{login,register}.tsx`, `app/(protected)/profil.tsx`. | Contrats gelés (`messages.py` / `messages.ts`, `CONTRACTS.md`, fixtures), briques pipeline (`session_context`, `session_router`, `image_assembler`, `tool_events`, `tools_registry`), API REST auth/users/itineraries + SQLite (`src/db/`, `src/security/`), checkpointer SQLite, `saved.tsx` + `userApi.ts`, durcissement sécurité (CORS, taille/type d'upload, rate limit), `docker-compose.yml` + `scripts/entrypoint.sh`, CI `.github/workflows/ci.yml`, `observability/latency.py` + `evaluation/latency/`, `scripts/seed_db.py`, `scripts/demo_check.py`, `docs/{BASE_AUDIT,ARCHITECTURE,DEMO,CONTRIBUTIONS}.md`, `README.md`, branding **Rihla / رحلة**, logo/favicon, logout sidebar, correction arabe de `Saved`. | 295 tests rapides + `ruff` verts (28 déc. 2026), `tsc --noEmit` exit 0, `demo_check.py` (GO/NO-GO), [évaluation de latence](evaluation/latency.md), **PR #1 à #5, #25, #26, #27, #30** + `feat/m5-demo-kit` et `release/v1.0`. |

---

## M1 — Synthèse et limites (Aicha ZEROUAL)

Le détail complet (méthode, ablation photo/texte/mélange, adaptateur linéaire non retenu, licences Wikimedia Commons et reproduction) figure dans [m1-vision.md](m1-vision.md).

- **Résultats clés** : Top-1 **54,9 %**, Top-3 **75,0 %**, Top-5 **81,2 %**, **0,0 %** de fausses reconnaissances hors liste (13,0 % incertaines, 87,0 % rejetées), latence médiane 120–230 ms sur CPU.
- **Limites** : 4 photos de référence par lieu ; les photos de téléphone peuvent différer du jeu de test Wikimedia Commons ; confusion possible entre monuments similaires (médersas, portes) ; poids du texte et seuils calibrés sur le jeu de test.

---

## M2 — Ce qui existait, ce qui a été ajouté, preuves et limites (Soumia ESSADQUI)

**Ce qui existait dans la base.** L'agent LangGraph (`src/rag/graph.py`) ne disposait que d'une recherche web Serper et de prompts en français et en anglais (`src/rag/prompts.py`). Il n'y avait ni corpus local, ni outil `search_knowledge`, ni détection de langue, ni voix arabe : la langue était choisie manuellement à la connexion.

**Ce que j'ai ajouté ou réécrit.** Un corpus de 110 documents sourcés (39 fr, 38 en, 33 ar ; Wikipédia et Wikivoyage avec `source_url`, licence, langue et date de récupération) est indexé dans Qdrant sous forme de 2 635 passages avec les embeddings `intfloat/multilingual-e5-small`. L'outil `search_knowledge` applique un seuil de refus de `0,869` au meilleur passage, renvoie les sources et l'agent répond « je ne sais pas » quand aucun passage n'est retenu. Les prompts, indices de reconnaissance et phrases parlées existent en fr, en et ar. `src/knowledge/lang.py` détecte la langue du message et porte les profils STT/TTS avec les voix Cartesia ; `LanggraphProcessor` met à jour la langue de la session, `graph.py` choisit le prompt dynamiquement et `service_factory.py` dérive `VOICE_IDS` de `LANG_PROFILES`. Voir les [résultats RAG mesurés](evaluation/rag.md).

**Limites.** La détection automatique change la langue de la session, du prompt, de l'indice et du nettoyage TTS, mais pas les services STT/TTS déjà créés à la connexion : une conversation commencée en français garde la voix française même si l'utilisateur passe à l'arabe. La voix arabe a été validée par un appel direct à l'API Cartesia (audio généré) mais pas par une écoute humaine ni une conversation WebRTC complète avec STT arabe. Les phrases arabes doivent être relues par un locuteur natif. Pour l'évaluation RAG, voir les limites détaillées dans [rag.md](evaluation/rag.md).

---

## M3 — Résultats et limites (Youssef FALAG)

Sur dix scénarios, M3 programme **43 visites sur 13 des 14 journées** sans violation détectée des contraintes dures. Pour les mêmes lieux par jour, les trajets cumulés représentent **783 minutes** avec M3, 937 avec l'ordre alphabétique et 925 avec le LLM. Les deux ordres de référence dépassent le budget sur deux scénarios. La relecture hors ligne reproduit toutes les mesures fonctionnelles.

Le scénario sans marches reste vide et un intérêt sur deux est satisfait. Les tests couvrent la synchronisation des étapes avec les signaux Pipecat. La démonstration WebRTC avec un avatar réel et les deux relectures de PR restent à documenter.

---

## M4 — Résultats et limites (Ayoub Samy)

L'interface Expo Router / React Native Web regroupe la carte Leaflet OSM (tracé GeoJSON, étapes numérotées, étape active), le formulaire de préférences validé, la barre de contrôle de visite (`step_control`), la carte de résultat de reconnaissance sans pourcentage trompeur, le panneau des sources citées, les sous-titres et la bascule **français / anglais / arabe (RTL)**. L'avatar 3D local (`GuideAvatar`) prend le relais avec animation et pointage lorsque la vidéo Tavus n'est pas disponible.

**Limites.** La vidéo Tavus fait du lip-sync mais pas de gestes ; le `GuideAvatar` 3D local s'anime avec la parole et pointe vers la carte sans lip-sync vidéo réaliste.

---

## M5 — Ce qui existait, ce qui a été ajouté, preuves et limites (Omaima ASSIF)

**Ce qui existait dans la base.** `compose.yml` ne lançait que Qdrant (backend et frontend commentés) ; l'authentification était simulée (`USE_MOCK = true`, `mockBackend.ts`) ; le profil affichait des statistiques fictives et un badge Premium ; `config.py` exigeait `HEYGEN` et `TAVILY` inutilisés et omettait `TAVUS` et `SERPER` ; le chemin des monuments était relatif et fragile ; le buffer d'images entrait en collision entre sessions (`total_chunks`) ; la mémoire de conversation était `InMemorySaver` ; aucun test automatisé ni CI n'existait.

**Ce que j'ai ajouté ou réécrit.**

| PR / Branche | Contenu principal |
|---|---|
| **PR #1** (`feat/m5-skeleton`) | Arborescence cible 11.1/11.2, contrats gelés `messages.py` / `messages.ts`, `CONTRACTS.md`, fixtures JSON, briques pipeline (`session_context`, `session_router`, `image_assembler`, `tool_events`, `tools_registry`), `config.py`, montage `ROUTERS`, stubs `MOCK_MODULES`, groupes `uv`. |
| **PR #2** (`feat/m5-auth-db`) | Base SQLite (`src/db/`), sécurité mots de passe & JWT (`src/security/`), endpoints `/auth/*`, `/me`, `/itineraries` et tests API. |
| **PR #3** (`feat/m5-frontend-auth`) | Connexion/inscription branchées sur le vrai backend, suppression de `USE_MOCK` / `mockBackend.ts`, vraies statistiques dans `profil.tsx`. |
| **PR #4** (`feat/m5-docker`) | `docker-compose.yml` complet (Qdrant, backend, frontend nginx), `Dockerfile` Python 3.12 CPU non-root, `scripts/entrypoint.sh` et `.env.example`. |
| **PR #5** (`feat/m5-ci-tests`) | Pipeline GitHub Actions (`.github/workflows/ci.yml`), `tests/conftest.py` et configuration pytest/ruff. |
| **PR #25** (`feat/m5-integration`) | Checkpointer SQLite persistant (`db/checkpointer.py`), branchement réel des modules M1–M3 dans `main.py` et `pipeline/runner.py`. |
| **PR #26** (`feat/m5-e2e`) | Scénario de démo bout en bout avec services externes simulés (`tests/e2e/test_demo_scenario.py`) et tests pipeline. |
| **PR #27** (`feat/m5-latency`) | `observability/latency.py`, script `evaluation/latency/measure_latency.py` et rapport [evaluation/latency.md](evaluation/latency.md). |
| **PR #30** (`feat/m5-saved-hardening`) | Onglet `saved.tsx`, `userApi.ts`, limitation de débit (`rate_limit.py`), validation des uploads (`uploads.py`), CORS restreint. |
| `feat/m5-demo-kit` | `scripts/seed_db.py`, `scripts/demo_check.py`, `docs/DEMO.md`, `docs/ARCHITECTURE.md`, `docs/BASE_AUDIT.md`, volumes Docker et fins de ligne LF, branding **Rihla / رحلة**, logo `icon.png`, favicon `64×64`, bouton Logout sidebar, traductions arabes de `Saved` corrigées. |
| `release/v1.0` | Consolidation de `README.md` et `docs/CONTRIBUTIONS.md`, PR `develop` → `main` et tag `v1.0`. |

**Preuves.**
- `git shortlog -sn --no-merges` : 25 commits par `Omaima` (sur `feat/m5-demo-kit`), 9 PRs fusionnées + kit démo et release.
- Backend : `pytest -q -m "not slow"` → **295 tests verts**, `ruff check src tests scripts` → aucune erreur.
- Frontend : `npx tsc --noEmit` → exit 0.
- Déploiement : `docker compose up -d --build` (Qdrant, backend, frontend `healthy`) et vérification `scripts/demo_check.py`.

**Limites.**
- SQLite et un processus backend unique conviennent à une démonstration, pas à une montée en charge multi-instances.
- Les chiffres publiés dans [evaluation/latency.md](evaluation/latency.md) proviennent d'horodatages simulés (validation de l'instrumentation, pas des latences réseau réelles des fournisseurs).
- En démo, la vidéo Tavus peut renvoyer `400 BAD REQUEST` selon le compte/persona et bloquer l'audio ; `AVATAR_VIDEO_ENABLED=false` bascule proprement en WebRTC audio + avatar 3D local.

---

## Statistiques Git du dépôt (au 28 décembre 2026)

Commits hors merges (`git shortlog -sn --no-merges`) sur la branche courante (`feat/m5-demo-kit`) :

| Auteur Git | Rôle | Commits |
|---|---|---:|
| `7ayoub15` | M4 — Ayoub Samy | 50 |
| `Omaima` | M5 — Omaima ASSIF | 25 |
| `ESSADQUI` | M2 — Soumia ESSADQUI | 21 |
| `Aicha ZEROUAL` | M1 — Aicha ZEROUAL | 14 |
| `Ussefflg` | M3 — Youssef FALAG | 13 |

*(32 Pull Requests fusionnées au total dans `develop`, jusqu'à la PR #32.)*
