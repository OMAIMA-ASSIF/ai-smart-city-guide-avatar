# Audit de la base et état du projet

Ce document conserve la trace de l'audit du prototype de départ et résume ce qui a été
ajouté, corrigé ou laissé en l'état. Il distingue explicitement la **base héritée** (commit
`82ec8bc`, « init: Morocco Travel Avatar prototype ») de l'**état actuel** du dépôt
(`develop` au commit `c762239`, complété par la branche `feat/m5-demo-kit`).

## 1. Base déclarée

- **Origine** : prototype *Morocco Travel Avatar* importé dans le dépôt au premier commit
  `82ec8bc` (125 fichiers suivis). Le README d'origine ne contenait qu'un titre.
- **Taille mesurée de la base** : 17 fichiers Python (`travel-avatar-backend/`) pour
  1 651 lignes, 39 fichiers TypeScript/TSX (`travel-avatar-frontend/`) pour 7 350 lignes,
  21 photos de monuments dans `travel-avatar-backend/monuments/`, un `compose.yml` qui ne
  lançait que Qdrant.
- **Ce qui était déjà fonctionnel** : le pipeline vocal temps réel WebRTC (Pipecat,
  SmallWebRTC), VAD Silero, STT/TTS Cartesia, LLM `gpt-oss-120b` via Groq, avatar vidéo Tavus,
  un agent LangGraph avec deux outils (recherche web Serper et géocodage Google) et une
  application Expo/React Native avec un écran d'accueil et une carte Leaflet.
- **Ce que le rapport d'origine décrivait sans code correspondant** : le RAG textuel sourcé,
  la détection automatique de langue, le calcul d'itinéraire et la synchronisation de la carte
  avec la parole.

## 2. État réel du code de la base

Constats de l'audit initial, vérifiés dans le prototype `82ec8bc` :

| Composant | État réel dans le code de base | Constat |
|---|---|---|
| Pipeline vocal | WebRTC (SmallWebRTC), VAD Silero, STT Cartesia, LLM `gpt-oss-120b` via Groq, TTS Cartesia sonic-3, avatar vidéo Tavus | Fonctionnel ; c'est l'actif principal du prototype |
| Agent | LangGraph avec 2 outils : recherche web (Serper) et géocodage Google | Aucun calcul d'itinéraire : le LLM improvisait l'ordre des étapes |
| Reconnaissance | OpenCLIP ViT-B-32 générique, 21 images de référence (une par monument) dans Qdrant | Aucune mesure Top-1/Top-5, aucun seuil d'abstention (toujours le Top-1), pas de gestion des monuments hors liste |
| RAG | Qdrant ne contenait que des vecteurs d'images | Pas de RAG textuel, pas de corpus, pas de sources citées |
| Multilingue | Prompts EN/FR, langue choisie manuellement à la connexion | Pas de détection automatique, pas d'arabe |
| Carte | Leaflet, liste de destinations codée en dur, pins reçus par `geocode_data` | Pas de tracé d'itinéraire, pas de synchronisation avec la parole |
| Avatar | Vidéo Tavus (lip-sync), `Avatar3D.tsx` non branché, `avatar.glb` absent | Aucune gestuelle, 3D inutilisée |
| Authentification | `USE_MOCK = true` dans le frontend, utilisateurs en mémoire | Aucun vrai backend utilisateur |
| Profil | Statistiques codées en dur (12 voyages, 5 favoris, 4.8), badge Premium | Données fictives |
| Docker | `compose.yml` ne lançait que Qdrant ; backend et frontend commentés | Déploiement non reproductible |
| Tests | `test_tools.py` était un script manuel | Aucun test automatisé |

## 3. Écarts avec le cahier des charges et réponse apportée

| Exigence | Base | Travail réalisé | Responsable |
|---|---|---|---|
| Reconnaître un lieu à partir d'une image avec abstention | Top-1 sans seuil | Évaluation Top-1/Top-5, calibration, trois statuts `recognized`/`uncertain`/`unknown` | M1 |
| Base de connaissances culturelle sourcée | Absente (web uniquement) | Corpus de 110 documents avec métadonnées, RAG avec citations, seuil de refus | M2 |
| Dialogue et multilinguisme | EN/FR, choix manuel | Détection de langue, arabe, prompts et voix alignés, RTL | M2 / M4 |
| Itinéraire selon durée, intérêts, accessibilité | Aucun calcul | Moteur déterministe sur 60 POI, 6 villes, contraintes | M3 |
| Carte, étapes désignées, commentaire vocal synchronisé | Pins seulement | Tracé GeoJSON, étapes numérotées, étape active pilotée par la voix, contrôles de visite | M4 / M3 |
| Avatar guide et gestuelle | Vidéo lip-sync | Avatar 3D local animé et gestes synchronisés, en complément de Tavus | M4 |
| Scénario de démo bout en bout et plateforme fiable | Non scénarisé | Auth JWT + SQLite, Docker complet, CI, tests, seed et contrôle GO/NO-GO, script de démo | M5 |

## 4. Défauts techniques de la base et traitement actuel

| Défaut relevé dans la base | Traitement dans le dépôt actuel | Statut |
|---|---|---|
| Chemin des monuments relatif et fragile (`travel-avatar-backend/monuments`) | Nouveau module M1 sur `data/landmarks/` avec 37 lieux, 148 références et seuils validés ; les anciens fichiers `monuments/` et `src/rag/monument_classifier.py` restent suivis par Git mais ne sont plus utilisés par le pipeline actif | Remplacé (legacy non supprimé) |
| Buffer d'images indexé par `total_chunks` (collision entre sessions) | `src/pipeline/image_assembler.py` indexe par `(session_id, image_id)` avec TTL et limite de taille ; tests associés | Corrigé |
| Phrase de réponse à l'image codée en anglais quelle que soit la langue | `src/pipeline/landmark_handler.py` choisit la langue de la session (`fr`, `en`, `ar`) ; les phrases restent marquées **provisoires** en attendant leur remplacement par `spoken_messages.py` | Corrigé partiellement |
| Température LLM à 0.9 pour un guide factuel | `LLM_TEMPERATURE` par défaut à 0.3 dans `src/config.py` | Corrigé |
| Nettoyage de texte supprimant `/`, `,`, `&`, `+`, `$` | `src/pipeline/text_cleaner.py` conserve ces caractères, les heures et les chiffres ; 5 tests dédiés | Corrigé |
| Clés obligatoires inutiles (`HEYGEN`, `TAVILY`) alors que le code utilise Tavus et Serper | `src/config.py` exige `GROQ_API_KEY`, `CARTESIA_API_KEY`, `SERPER_API_KEY`, `GOOGLE_MAPS_API_KEY`, et `TAVUS_API_KEY` seulement si `AVATAR_VIDEO_ENABLED=true` | Corrigé |
| `TAVUS_API_KEY` et `SERPER_API_KEY` absentes de `.env.example` | `.env.example` racine et `travel-avatar-backend/.env.example` listent toutes les clés, dont Tavus, Serper et `AVATAR_VIDEO_ENABLED` | Corrigé |
| Agent et mémoire recréés à chaque connexion (`InMemorySaver`) | `src/db/checkpointer.py` fournit un checkpointer SQLite partagé, branché dans `main.py` et `BotRunner` ; `InMemorySaver` ne reste qu'un repli pour les essais hors serveur dans `create_workflow_graph` | Corrigé |
| Authentification simulée (`USE_MOCK`, utilisateurs en mémoire) | Backend JWT + SQLite (`src/api/auth.py`, `src/api/users.py`, `src/db/`), services frontend branchés sur l'API réelle ; `USE_MOCK` et `mockBackend.ts` supprimés | Corrigé |
| Statistiques de profil codées en dur | Statistiques calculées depuis SQLite (`/me`, `/itineraries`) ; l'écran profil affiche les données réelles | Corrigé |
| Déploiement incomplet | `docker-compose.yml` avec Qdrant, backend et frontend, healthchecks, volumes, entrypoint d'indexation ; `.env.example` ; CI GitHub Actions | Corrigé |
| Aucun test automatisé | 42 fichiers de tests pytest côté backend (295 tests rapides réussis le 28 décembre 2026, 5 tests lents), tests frontend Node, ruff, eslint, build Docker en CI | Corrigé |

## 5. Ce qui a été construit, par rôle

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

## 6. État vérifié du dépôt (28 décembre 2026)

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

## 7. Limites et dette restante

- `travel-avatar-backend/monuments/`, `src/rag/monument_classifier.py` et
  `src/rag/test_tools.py` sont des fichiers hérités conservés mais hors du pipeline actif ;
  les supprimer demanderait de vérifier qu'aucun script externe ne les référence.
- Les phrases parlées de `landmark_handler.py` restent provisoires et doivent être remplacées
  par les phrases validées de `spoken_messages.py` ; les phrases arabes doivent être relues par
  un locuteur natif.
- Le typecheck TypeScript du frontend n'est pas bloquant en CI (erreurs préexistantes
  signalées dans le workflow).
- La vidéo Tavus ne produit pas de gestes ; la gestuelle est portée par l'avatar 3D local.
  La voix arabe a été vérifiée par un appel direct à l'API Cartesia, sans écoute humaine
  complète.
- Les mesures de latence publiées (`docs/evaluation/latency.md`) reposent sur des
  horodatages simulés : elles valident l'instrumentation, pas les temps de réponse réels des
  fournisseurs.
- Les limites propres à chaque module (seuils, biais d'évaluation, estimations de trajet,
  services STT/TTS fixés à la connexion) sont détaillées dans `docs/ARCHITECTURE.md` et
  `docs/evaluation/`.
