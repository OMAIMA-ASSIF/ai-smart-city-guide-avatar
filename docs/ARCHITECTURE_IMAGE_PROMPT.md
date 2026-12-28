# Prompt pour générer l'image d'architecture du projet

Ce fichier contient un prompt prêt à coller dans ChatGPT (génération d'image) pour produire
un schéma d'architecture fidèle au projet **Morocco Travel Avatar**. Le schéma décrit
uniquement des composants réellement présents dans le dépôt.

## Prompt principal (à copier-coller dans ChatGPT)

```text
Create a clean, professional software architecture diagram for a project called
"Morocco Travel Avatar" — an AI multilingual tour guide for Morocco.

STYLE
- Modern flat vector architecture diagram, wide landscape 16:9, white or very light
  gray background, generous spacing, crisp sans-serif typography, all text large and
  legible, consistent icon style, subtle color coding, no clutter.
- Show data flows with clear labeled arrows. Use solid arrows for synchronous
  REST/HTTPS calls and dashed arrows for WebRTC streaming / data channel / external
  API calls. Add a small legend at the bottom.
- Do not invent components, clouds, microservices, Kubernetes, Redis, Kafka or
  databases that are not listed below. Keep every label exactly as written (concise,
  in English, no accents).

LAYOUT — four horizontal layers from top to bottom:

1) USERS & CLIENTS (top)
- A card "User" with icons for microphone and camera/photo upload.
- Below it, a large card "Frontend — Expo / React Native Web (Nginx :8080)" containing
  small sub-cards:
  * "Login / Auth"
  * "Guide Home (voice chat + subtitles)"
  * "Explorer (Leaflet map + itinerary panel)"
  * "Saved Itineraries"
  * "Profile & Stats"
  * "3D Guide Avatar / Tavus Video toggle"
  * "i18n FR / EN / AR (RTL)"
- Connect User to Frontend with arrows labeled "voice", "photo", "text".
- Show an external tile card "OpenStreetMap Tiles" connected to the Explorer map
  with a dashed arrow labeled "map tiles (HTTPS)".

2) BACKEND — FastAPI :3001 (middle, largest layer)
A big container labeled "Backend — FastAPI :3001 — Python 3.12" with four grouped
sub-containers arranged left to right:

  a) "REST API (JWT)"
     - "/api/landmark/identify"
     - "/api/knowledge/search + /sources"
     - "/api/itinerary , /api/pois , /api/route"
     - "/auth , /me , /itineraries"
     - "POST /offer (WebRTC SDP)"

  b) "Realtime Voice Pipeline — Pipecat"
     - "WebRTC + Data Channel"
     - "VAD Silero"
     - "STT Cartesia"
     - "LangGraph Agent"
     - "TTS Cartesia"
     - "Image Assembler (chunks)"
     - "Itinerary Narrator (step_focus / step_done)"
     - "Latency Observer"

  c) "Core Modules"
     - "M1 Vision — CLIP ViT-B/32 + 3 thresholds (recognized / uncertain / unknown)"
     - "M2 Knowledge — RAG embeddings multilingual-e5-small, refusal threshold 0.869"
     - "M3 Planner — deterministic itinerary over 60 POIs in 6 cities"
     - "M5 Security — bcrypt passwords, JWT, rate limiting, upload validation"

  d) "Data Access"
     - "SQLAlchemy repositories"
     - "SQLite checkpointer"
     - "Qdrant client"

3) DATA LAYER (bottom-left / center)
- Card "Qdrant :6333 (vector database)" with two collections:
  * "landmarks — 37 places, 148 reference photos"
  * "knowledge — 110 documents, 2635 chunks"
- Card "SQLite (/app/data/app.db)" with tables:
  * "users"
  * "itineraries"
  * "favorites"
  * "session_logs"
  * "LangGraph checkpoints"
- Card "Project Data & Docs" with:
  * "data/landmarks (photos + thresholds)"
  * "data/corpus (sources.csv, QA gold)"
  * "data/planner (POIs, cities, intercity)"
- Arrows from Backend modules to Qdrant and SQLite labeled "vectors / search" and
  "read / write".

4) EXTERNAL AI & API SERVICES (right side, vertical column of cards)
- "Groq — LLM openai/gpt-oss-120b"
- "Cartesia — STT + TTS (FR / EN / AR voices)"
- "Tavus — optional video avatar (AVATAR_VIDEO_ENABLED)"
- "Serper — web search"
- "Google Maps / Places — geocoding & nearby places"
Connect them to the backend with dashed arrows labeled with the protocol/role
(e.g. "LLM calls", "speech-to-text / text-to-speech", "WebRTC video", "search API",
"geocoding API").
Add a small dashed card "LangSmith (optional tracing)" connected to the agent.

KEY FLOW CALLOUTS (small numbered badges along the diagram, with a compact legend):
1. Voice question: User → WebRTC → STT → LangGraph → TTS → WebRTC.
2. Photo: User → Frontend chunks → Backend Image Assembler → M1 Vision → landmark_result
   on data channel.
3. Knowledge question: LangGraph → M2 search_knowledge → Qdrant → sources on data channel.
4. Itinerary: Preferences → M3 Planner → itinerary_data → Leaflet map + narrator
   (step_focus / step_done).
5. Saved itineraries: Frontend → REST /auth + /itineraries → SQLite.

Also show three small badges: "Docker Compose: qdrant + backend + frontend",
"CI: ruff + pytest + eslint + Docker build", "Tests: 295 fast backend tests".

FINAL CHECK
- All labels must be spelled exactly as listed above.
- Keep the diagram balanced and readable; put the backend container in the center,
  clients on top, data at bottom-left, external services on the right.
- Include the title "Morocco Travel Avatar — Architecture" at top-left.
```

## Version courte (si ChatGPT simplifie trop le schéma)

```text
Professional flat vector architecture diagram, 16:9, white background, title
"Morocco Travel Avatar — Architecture". Four layers:
(1) User + "Frontend Expo/React Native Web (Nginx :8080)" with Login, Voice Guide,
Explorer Map, Saved Itineraries, Profile, 3D/Tavus Avatar toggle, i18n FR/EN/AR.
(2) Central "Backend FastAPI :3001" with groups: REST API (JWT, /api/landmark,
/api/knowledge, /api/itinerary, /auth, /me, /itineraries, /offer); Pipecat WebRTC
pipeline (Silero VAD, Cartesia STT/TTS, LangGraph Agent, Image Assembler, Itinerary
Narrator, Latency Observer); Core modules M1 Vision (CLIP), M2 RAG (Qdrant, threshold
0.869), M3 Planner (60 POIs, 6 cities), M5 Security (JWT, rate limit).
(3) Bottom-left data: Qdrant :6333 with collections "landmarks" and "knowledge";
SQLite app.db with users, itineraries, favorites, session_logs, checkpoints; project
data folders.
(4) Right column external services with dashed arrows: Groq gpt-oss-120b, Cartesia
STT/TTS, Tavus optional video avatar, Serper web search, Google Maps/Places,
OpenStreetMap tiles, optional LangSmith.
Label arrows: REST/HTTPS (solid), WebRTC/data channel (dashed), external APIs (dashed).
Add legend and three badges: "Docker Compose: qdrant + backend + frontend",
"CI: ruff + pytest + eslint + Docker build", "295 backend tests". Clean, uncluttered,
large readable labels, no invented components.
```

## Conseils d'utilisation

- Coller le **prompt principal** dans ChatGPT et demander une image au format paysage
  (`16:9`).
- Si le texte généré est mal orthographié ou trop petit, demander une régénération avec
  « less text, larger fonts, cleaner layout » ou utiliser la version courte.
- Le schéma ne doit pas montrer de secrets, de clés API, ni de composants absents du
  dépôt ; les mentions `Tavus` et `LangSmith` sont optionnelles et doivent rester
  signalées comme telles.
