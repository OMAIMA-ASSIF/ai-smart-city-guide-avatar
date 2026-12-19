# Contrats entre modules

Source de vérité : `travel-avatar-backend/src/pipeline/messages.py` (Python) et
`travel-avatar-frontend/src/types/messages.ts` (TypeScript). Ce document les résume.
Les fixtures de `docs/fixtures/` sont des exemples valides ; `tests/test_fixtures_contract.py`
vérifie qu'elles respectent le contrat.

## 1. Règles

1. **Gelé après le sprint 0.** Pour modifier un contrat : une pull request qui change `messages.py`,
   `messages.ts`, ce document et la fixture concernée, relue par les membres qui utilisent le champ.
2. **Tous les index commencent à 0** (étapes, jours). L'interface affiche `index + 1`.
3. Les noms de champs sont en `snake_case`, dans les deux langages.
4. Un message du data channel est un objet JSON avec un champ `type`. Un type inconnu est ignoré, jamais une erreur.
5. Ajouter un champ optionnel est compatible ; renommer, supprimer ou changer le sens d'un champ ne l'est pas.

## 2. Messages du data channel

| `type` | Sens | Écrit par | Lu par | Modèle Python |
|---|---|---|---|---|
| `stt_interim`, `stt_final`, `llm_chunk`, `llm_complete`, `geocode_data` | backend → client | base (existant) | M4 | (dict, voir `tool_events.py`) |
| `landmark_result` | backend → client | M1 | M4, M2 | `LandmarkResult` |
| `sources` | backend → client | M2 | M4 | `Sources` |
| `itinerary_data` | backend → client | M3 | M4 | `ItineraryData` |
| `step_focus` | backend → client, juste avant le commentaire d'une étape | M3 | M4 | `StepFocus` |
| `step_done` | backend → client | M3 | M4 | `StepDone` |
| `image_chunk` | client → backend | M4 | M5 (`ImageAssembler`) | `ImageChunk` |
| `preferences` | client → backend | M4 | M3 | `Preferences` |
| `step_control` | client → backend (`next`, `previous`, `repeat`, `goto`) | M4 | M3 | `StepControl` |

## 3. REST

| Endpoint | Propriétaire | Entrée → sortie |
|---|---|---|
| `POST /api/landmark/identify` | M1 | image → `LandmarkResult` |
| `GET /api/landmark`, `GET /api/landmark/{id}` | M1 | liste, détail des lieux reconnaissables |
| `GET /api/knowledge/search?q=&lang=&landmark_id=` | M2 | passages sourcés (`Sources`) |
| `GET /api/knowledge/sources` | M2 | bibliographie |
| `POST /api/itinerary` | M3 | `Preferences` → `ItineraryData` |
| `GET /api/pois?city_id=&tag=`, `GET /api/route` | M3 | POI, tracé GeoJSON |
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `GET /me` | M5 | sprint 1 |
| `GET/POST/DELETE /itineraries` | M5 | sprint 1 |

Au sprint 0, les trois premiers groupes sont des **stubs** qui renvoient les fixtures
(`MOCK_MODULES`, voir §5). `POST /api/landmark/identify?status=uncertain` ou `unknown` choisit la fixture.

## 4. Statuts de reconnaissance (`LandmarkResult.status`)

- `recognized` : score 1 ≥ `hi` et écart avec le score 2 ≥ `margin` → `landmark` renseigné.
- `uncertain` : entre les deux → `landmark` vide, `top_k` à proposer à l'utilisateur.
- `unknown` : score 1 < `lo` → l'avatar dit qu'il ne reconnaît pas le lieu.

## 5. Comment brancher son module (sans modifier les fichiers des autres)

| Je veux... | Je fais... |
|---|---|
| Ajouter des outils à l'agent | créer `src/rag/tools_xxx.py` avec `get_xxx_tools() -> list` : `tools_registry.get_all_tools()` le charge tout seul (M2 : `tools_knowledge.py` / `get_knowledge_tools`, M3 : `tools_itinerary.py` / `get_itinerary_tools`) |
| Envoyer un message au client quand mon outil répond | `register_tool_event('mon_outil', handler)` dans `src/pipeline/tool_events.py` ; le handler renvoie une liste de messages (dicts avec `type`) |
| Traiter une image reçue (M1) | `router.on_image_ready = landmark_handler.handle_image` (`async (image_bytes, session)`) |
| Piloter la visite guidée (M3) | `router.on_step_control = narrator.handle_control` (`async (control, session)`) |
| Lire ou écrire l'état d'une conversation | `SessionContext` (`src/pipeline/session_context.py`) : `landmark` (M1), `preferences` (via `preferences`), `itinerary` et `step_index` (M3), `language` |
| Ajouter un nouveau router REST | créer `src/api/mon_module.py` avec `router = APIRouter(...)` puis l'ajouter à `ROUTERS` dans `src/api/__init__.py` (une ligne) |
| Récupérer mon service dans un endpoint | `Depends(get_recognizer)`, `Depends(get_retriever)`, `Depends(get_planner)` (`src/api/deps.py`), après avoir rangé le service dans `app.state` |
| Cesser de simuler mon module | retirer son nom de `DEFAULT_MOCKED` dans `src/api/_fixtures.py` quand le vrai module est prêt ; `MOCK_MODULES=` (vide) dans `.env` désactive tous les stubs en local |

## 6. Fixtures

`docs/fixtures/` : `landmark_result.recognized.json`, `.uncertain.json`, `.unknown.json`, `sources.sample.json`,
`itinerary.sample.json`, `step_focus.sample.json`, `preferences.sample.json`.
Ce sont des **versions de départ** fournies au sprint 0 : leur propriétaire (M1, M2, M3, M4) peut les remplacer
par des exemples plus riches, à condition que `tests/test_fixtures_contract.py` reste vert.
