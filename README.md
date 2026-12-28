# Rihla (رحلة) — AI Smart City Guide Avatar

**Rihla** (`رحلة` en arabe) est un guide touristique intelligent pour le Maroc (Projet F). Il combine un dialogue vocal temps réel en **français, anglais et arabe**, la **reconnaissance de monuments par photo avec abstention**, un **corpus culturel sourcé avec RAG**, un **moteur d'itinéraire déterministe sous contraintes**, une **carte interactive synchronisée avec la voix**, un **avatar 3D / vidéo**, une **authentification JWT réelle** et une plateforme **testée et déployable via Docker**.

---

## Base reprise (déclaration)

Ce projet repart d'un prototype existant (**Morocco Travel Avatar**) audité avant le développement (voir [docs/BASE_AUDIT.md](docs/BASE_AUDIT.md)).

- **Ce qui existait dans la base** :
  - Pipeline vocal temps réel WebRTC (SmallWebRTC, VAD Silero, STT/TTS Cartesia, LLM Groq, avatar vidéo Tavus optionnel).
  - Agent LangGraph avec recherche web Serper et géocodage Google.
  - Reconnaissance OpenCLIP ViT-B-32 sur 21 images (une par monument) sans évaluation ni seuil d'abstention.
  - Interface Expo / React Native avec carte Leaflet à destinations codées en dur, authentification simulée (`USE_MOCK = true`), statistiques fictives et composant `Avatar3D.tsx` non branché.
- **Ce que notre équipe a ajouté et mesuré** :
  - **M1 — Vision & abstention** : 37 lieux, 148 photos de référence sous licence libre, 422 photos de test, fusion photo + texte CLIP, abstention à trois statuts (`recognized`, `uncertain`, `unknown`), endpoint `/api/landmark/identify` et handler du pipeline (**Top-1 54,9 %**, **Top-3 75,0 %**, **0 % de fausses reconnaissances hors liste**, 120–230 ms sur CPU).
  - **M2 — Corpus, RAG & multilinguisme** : corpus sourcé de 110 documents fr/en/ar (2 635 passages dans Qdrant avec `intfloat/multilingual-e5-small`), outil `search_knowledge` avec seuil de refus `0,869`, citations, prompts et indices fr/en/ar, détection de langue, nettoyage TTS et voix arabes Cartesia (**38/40 réponses correctes**, **9/10 pièges refusés**, **fidélité 40/40**).
  - **M3 — Moteur d'itinéraire & visite guidée** : catalogue de 60 POI dans 6 villes, préférences validées, distance Haversine et matrice interurbaine, solveur sous contraintes, outils `plan_itinerary` / `find_places`, narrateur synchronisé (`step_focus` / `step_done` / `step_control`). Sur 10 scénarios : **43 visites**, **0 violation de contrainte dure**, **783 min de trajet** contre 937 (alphabétique, −16,44 %) et 925 (LLM, −15,35 %).
  - **M4 — Interface, carte & avatar** : carte Leaflet OSM avec tracé GeoJSON et étapes actives, formulaire de préférences, panneau d'itinéraire, barre de contrôle de visite, avatar 3D local animé avec bascule 3D/vidéo, carte de résultat de reconnaissance (sans pourcentage), panneau de sources, sous-titres, interface fr/en/ar avec RTL, repli de synthèse navigateur.
  - **M5 — Plateforme, qualité & intégration** : contrats gelés `messages.py` / `messages.ts` et fixtures, authentification JWT et base SQLite réelle, itinéraires sauvegardés et profil réel, durcissement sécurité (CORS, taille/type d'images, rate limit), checkpointer SQLite, intégration des modules M1–M3 dans le pipeline, `docker-compose.yml` complet avec entrypoint, CI GitHub Actions, observabilité des latences, kit de démo (`seed_db.py`, `demo_check.py`, `DEMO.md`), branding **Rihla / رحلة** et logo/favicon dédiés.

> **Règle d'honnêteté** : ce README et les documents `docs/` ne décrivent que ce qui existe réellement dans le code et peut être démontré. Les fonctionnalités absentes du prototype (RAG textuel, seuil 0.85, détection automatique de langue) n'ont pas été reprises sans implémentation et mesure réelles.

---

## Démarrage rapide (en une commande)

### Prérequis
- **Docker** et **Docker Compose** (v2)
- Clés API : Groq, Cartesia, Serper, Google Maps *(et Tavus uniquement si la vidéo d'avatar est activée)*

### Lancer la plateforme

```powershell
# 1. Configurer les variables d'environnement (à la racine)
Copy-Item .env.example .env
# Remplir les clés API dans .env et mettre :
#   MOCK_MODULES=                 (vide pour désactiver les fixtures)
#   AVATAR_VIDEO_ENABLED=false    (recommandé pour la démo audio + avatar 3D sans Tavus)

# 2. Construire et démarrer Qdrant, Backend et Frontend
docker compose up -d --build
```

Au premier démarrage, l'entrypoint du backend attend Qdrant, télécharge CLIP et les embeddings, et indexe automatiquement les collections `landmarks` et `knowledge` si elles sont vides.

### Initialiser le compte de démonstration et vérifier

```powershell
# Créer le compte démo (demo@morocco.travel / demo1234) et 2 itinéraires
docker compose exec backend python scripts/seed_db.py

# Vérification GO / NO-GO complète avant démonstration
docker compose exec backend python scripts/demo_check.py --frontend-url http://frontend --qdrant-url http://qdrant:6333
```

### URLs locales
- **Frontend web (Rihla)** : http://localhost:8080
- **Backend API & Swagger** : http://localhost:3001/docs
- **Healthcheck backend** : http://localhost:3001/health
- **Dashboard Qdrant** : http://localhost:6333/dashboard

> **Note micro / WebRTC** : le navigateur exige `http://localhost` ou HTTPS pour autoriser le microphone.

---

## Variables d'environnement (`.env` à la racine)

Voir [.env.example](.env.example) pour la liste commentée complète :

| Variable | Rôle | Défaut / Remarque |
|---|---|---|
| `GROQ_API_KEY` | LLM (`openai/gpt-oss-120b`) | Requise |
| `CARTESIA_API_KEY` | STT (`ink-whisper`) et TTS (`sonic-3`) | Requise |
| `CARTESIA_VOICE_{FR,EN,AR}` | Surcharge optionnelle des voix Cartesia | Vide (voix par défaut) |
| `SERPER_API_KEY` | Recherche web de repli | Requise |
| `GOOGLE_MAPS_API_KEY` | Géocodage / lieux | Requise |
| `AVATAR_VIDEO_ENABLED` | Active la vidéo Tavus si `true` | `true` (`false` = audio + avatar 3D local) |
| `TAVUS_API_KEY` | Avatar vidéo Tavus | Requise uniquement si `AVATAR_VIDEO_ENABLED=true` |
| `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` | Traçage LangSmith | Optionnel |
| `QDRANT_URL` | URL de Qdrant | `http://qdrant:6333` (Docker) / `http://localhost:6333` (local) |
| `DATABASE_URL` | Base SQLite applicative | `sqlite:////app/data/app.db` |
| `JWT_SECRET`, `JWT_ACCESS_MINUTES`, `JWT_REFRESH_DAYS` | Sécurité JWT | À changer hors développement |
| `CORS_ORIGINS` | Origines web autorisées | `http://localhost:8080,...` |
| `MAX_UPLOAD_MB` | Taille max des images envoyées | `8` |
| `AUTH_RATE_LIMIT`, `LANDMARK_RATE_LIMIT`, `RATE_LIMIT_WINDOW_SECONDS` | Limitation de débit | `20`, `30`, `60` |
| `MOCK_MODULES` | Modules simulés par fixtures | **`MOCK_MODULES=` (vide)** pour la démo réelle |
| `QDRANT_HTTP_PORT`, `QDRANT_GRPC_PORT`, `BACKEND_PORT`, `FRONTEND_PORT` | Ports publiés | `6333`, `6334`, `3001`, `8080` |
| `EXPO_PUBLIC_API_BASE_URL` | URL du backend vue par le navigateur | `http://localhost:3001` |

**Sécurité** : `.env`, clés API et `.idea/` ne sont jamais commités.

---

## Architecture et documentation

```text
morocco-travel-avatar/
├── docker-compose.yml            # qdrant + backend (:3001) + frontend nginx (:8080)
├── .env.example                  # template des variables d'environnement
├── .github/workflows/ci.yml      # CI (ruff, pytest, eslint, typecheck, build Docker)
├── docs/
│   ├── BASE_AUDIT.md             # état vérifié du dépôt et résumés par rôle
│   ├── ARCHITECTURE.md           # architecture cible réellement implémentée
│   ├── CONTRACTS.md              # contrats REST et data channel WebRTC (gelés S0)
│   ├── CONTRIBUTIONS.md          # fiches de contribution consolidées des 5 membres
│   ├── DEMO.md                   # script minuté de démonstration (7 min) et plan B
│   ├── m1-vision.md              # rapport complet du module M1 (vision)
│   ├── evaluation/
│   │   ├── rag.md                # évaluation RAG (M2)
│   │   ├── planner.md            # évaluation itinéraire (M3)
│   │   └── latency.md            # instrumentation et latences p50/p95 (M5)
│   └── fixtures/                 # fixtures JSON conformes aux contrats
├── travel-avatar-backend/        # FastAPI, Pipecat, LangGraph, Qdrant, SQLite, pytest
└── travel-avatar-frontend/       # Expo Router, React Native Web, Leaflet, avatar 3D
```

---

## Tests et qualité

### Backend (`travel-avatar-backend/`)
```powershell
uv sync
uv run pytest -q -m "not slow"    # 295 tests rapides (hors vrai modèle CLIP)
uv run pytest -q -m slow          # tests avec le vrai modèle OpenCLIP
uv run ruff check src tests scripts
```

### Frontend (`travel-avatar-frontend/`)
```powershell
npm install
npx tsc --noEmit
```

### Évaluations reproductibles (depuis `travel-avatar-backend/`)
```powershell
python evaluation/vision/run_eval.py
python evaluation/planner/run_eval.py --out evaluation/planner/results/replay
python evaluation/latency/measure_latency.py --out evaluation/latency/results/replay
```

---

## Limites connues

- **Vision (M1)** : politique volontairement prudente (57,1 % des photos connues classées `uncertain`, 0 % de fausses reconnaissances hors liste) ; les photos de téléphone peuvent différer des photos Wikimedia Commons.
- **RAG (M2)** : seuil `0,869` calibré et évalué sur les mêmes 50 questions ; juge identique au générateur ; run final mêlant `gpt-oss-120b` et `gpt-oss-20b` (quota Groq).
- **Multilingue** : la détection automatique met à jour la session, le prompt, l'indice et le nettoyage TTS, mais les services STT/TTS sont créés à la connexion (reconnexion nécessaire pour changer la voix).
- **Itinéraire (M3)** : estimation Haversine par défaut (pas de calcul routier réel sans OSRM) ; le scénario strictement sans marches reste vide.
- **Avatar & Tavus** : la vidéo Tavus peut échouer en `400 BAD REQUEST` selon le compte/persona (`AVATAR_VIDEO_ENABLED=false` bascule proprement en WebRTC audio + avatar 3D local).
- **Plateforme (M5)** : SQLite et un processus backend unique conviennent à une démonstration, pas à une charge élevée ; les mesures de `docs/evaluation/latency.md` valident l'instrumentation avec des horodatages simulés.

---

## Équipe

| Rôle | Membre | Responsabilité |
|---|---|---|
| **M1** | Aicha ZEROUAL | Vision et reconnaissance de lieux avec abstention |
| **M2** | Soumia ESSADQUI | Corpus sourcé, RAG, dialogue et multilinguisme (fr/en/ar) |
| **M3** | Youssef FALAG | Moteur d'itinéraire déterministe et visite guidée |
| **M4** | Ayoub Samy | Avatar 3D, carte interactive, gestuelle et interface |
| **M5** | Omaima ASSIF | Plateforme, auth/BD, Docker, CI, tests, intégration et démo |

Voir [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md) pour le détail individuel, les preuves (PRs, commits, tests, métriques) et les limites par module.
