# Latence par tour de parole (M5)

## Résultats du 26 décembre 2026

Mesures du scénario scripté `evaluation/latency/scenarios.json` : 12 tours FR, EN et AR (photo, préférences, itinéraire, étapes). Les fournisseurs externes sont simulés par des frames Pipecat horodatées ; ces chiffres valident l'instrumentation et servent de référence reproductible, ils ne mesurent pas les appels réseau réels à Groq, Cartesia ou Tavus.

| Étape | Tours | p50 (ms) | p95 (ms) | min (ms) | max (ms) |
|---|---:|---:|---:|---:|---:|
| STT | 12 | 202,5 | 269,0 | 160,0 | 280,0 |
| Première réponse LLM | 12 | 600,0 | 829,0 | 450,0 | 840,0 |
| TTS | 12 | 185,0 | 226,75 | 165,0 | 235,0 |
| Vidéo | 12 | 405,0 | 483,5 | 340,0 | 500,0 |
| **Total** | **12** | **1375,0** | **1780,75** | **1115,0** | **1855,0** |

Le total est la somme des étapes mesurées d'un tour, de la fin de parole de l'utilisateur à la première image vidéo de l'avatar. Les percentiles utilisent une interpolation linéaire entre rangs voisins (même définition que `percentile()` dans `src/observability/latency.py`).

## Ce qui est mesuré et enregistré

`src/observability/latency.py` fournit `LatencyObserver`, branché sur le `PipelineTask` de `src/pipeline/runner.py`. Pour chaque tour, il observe uniquement les frames descendantes et calcule :

- **STT** : `VADUserStoppedSpeakingFrame` (ou `UserStoppedSpeakingFrame`) → `TranscriptionFrame` finale ;
- **Première réponse LLM** : `TranscriptionFrame` → premier `TextFrame` / `LLMTextFrame` non vide ;
- **TTS** : premier texte LLM → premier `TTSAudioRawFrame` ;
- **Vidéo** : premier `TTSAudioRawFrame` → première `OutputImageRawFrame` après ce chunk audio.

À la fin du tour, la mesure est ajoutée en JSON dans `SessionLog.latency_json` (une ligne `session_logs` par session, `session_id` conserve l'identifiant WebRTC ; `user_id` reste vide pour une session anonyme). Les colonnes `language`, `landmark_id` et `itinerary_id` reprennent l'état de la session au moment de l'écriture.

Si `LANGSMITH_API_KEY` est présent et que le traçage n'est pas désactivé, un run `latency.turn` est aussi envoyé à LangSmith dans le projet `LANGSMITH_PROJECT` avec les cinq durées en sortie. L'envoi part dans un thread séparé : une panne réseau ou LangSmith n'interrompt jamais le pipeline et n'ajoute pas d'attente sur le flux de frames.

## Reproduction

Depuis `travel-avatar-backend`, avec les dépendances du projet installées :

```sh
python evaluation/latency/measure_latency.py --out evaluation/latency/results/2026-12-26
```

Le script n'appelle aucun service externe et n'exige aucune clé API. Il écrit `turns.csv` (une ligne par tour) et `summary.json` (p50, p95, min, max, moyenne) dans le dossier indiqué, puis affiche le tableau ci-dessus.

Tests automatisés de l'observateur et du script :

```sh
python -m pytest tests/test_latency_observer.py -q
python -m ruff check src tests evaluation/latency/measure_latency.py
```

## Limites

- Les valeurs publiées ici viennent d'horodatages simulés : elles vérifient que l'observateur calcule et persiste correctement les étapes, pas la performance des fournisseurs réels. Les mesures réelles sont à lire dans `SessionLog` ou LangSmith pendant la démonstration.
- Un flux vidéo d'avatar continu peut envoyer des images avant la réponse : la première `OutputImageRawFrame` après le premier chunk TTS est une borne basse de la latence vidéo, pas une mesure de synchronisation labiale.
- En l'absence de vidéo (session audio seule), `video_ms` reste vide et le tour est clôturé au tour suivant ou à la fermeture de l'observateur.
- Douze tours scriptés donnent des percentiles indicatifs ; ils ne remplacent pas une campagne de mesures sur plusieurs sessions réelles.

[Scénarios](../../travel-avatar-backend/evaluation/latency/scenarios.json) · [Script de mesure](../../travel-avatar-backend/evaluation/latency/measure_latency.py) · [Résultats du 26 décembre](../../travel-avatar-backend/evaluation/latency/results/2026-12-26/summary.json) · [Observateur](../../travel-avatar-backend/src/observability/latency.py)
