# Module `vision` : reconnaissance de lieux (Membre 1)

Ce module doit permettre de **reconnaître un lieu à partir d'une photo**, avec la possibilité de **s'abstenir**
quand il n'est pas sûr. Il appartient au Membre 1 : les autres membres n'ont pas à modifier ces fichiers
(passer par une pull request relue par M1).

## Où en est-on

| # | Branche | Contenu | État |
|---|---|---|---|
| 1 | `feat/m1-registry` | Catalogue des lieux (`landmarks.json`), code de chargement et de vérification, photos de référence, jeu de test et jeu « hors liste » | fait |
| 2 | `feat/m1-embedder-index` | Calcul des embeddings CLIP et index de recherche | fait |
| 3 | `feat/m1-recognizer` | Score, seuils calibrés, trois statuts (`recognized`, `uncertain`, `unknown`), script d'évaluation | fait |
| 4 | `feat/m1-api-handler` | `POST /api/landmark/identify` et handler de photo du pipeline (le branchement dans `main.py` et le runner reste à faire par M5) | fait |
| 5 | `feat/m1-adapter` | Adaptateur léger (optionnel) | essayé, non retenu (gain non démontrable, voir `evaluation/vision/README.md`) |
| 6 | `docs/m1-final` | Résultats finaux et fiche de contribution | à faire |

## Ce qui existe aujourd'hui

- `schemas.py` : formes de données (`Landmark`, `RecognitionResult`, ...).
- `registry.py` : `load_landmarks()` et `LandmarkRegistry` lisent `data/landmarks/landmarks.json` et refusent
  les fichiers invalides (identifiant en double, image de référence absente, champ manquant).
- `embedder.py` : `ClipEmbedder` transforme une image (ou un texte) en vecteur de 512 nombres de norme 1 avec
  OpenCLIP (`CLIP_MODEL`, `CLIP_PRETRAINED`, par défaut ViT-B-32 / laion2b_s34b_b79k). Le modèle n'est chargé qu'au
  premier usage.
- `index.py` : `LandmarkIndex` garde un vecteur par photo de référence, cherche par similarité cosinus (meilleur
  score par lieu) et se sauvegarde dans `data/landmarks/index/landmarks.npz` (ignoré par Git). Une signature
  des photos et du modèle permet de savoir si l'index est périmé.
- `prompts.py` : phrases CLIP décrivant chaque lieu (le catalogue peut les remplacer via `text_prompts`).
- `abstention.py` : `decide()` donne le statut à partir des scores et des seuils ; `calibrate()` choisit les
  seuils (politique « modérément stricte ») ; `thresholds.json` les enregistre.
- `recognizer.py` : `LandmarkRecognizer.identify(image_bytes, lang)` renvoie un `RecognitionResult` (statut,
  lieu reconnu, 5 meilleurs candidats avec leur score, seuils, durée). `build_recognizer(config)` assemble le tout
  et reconstruit l'index s'il manque ou s'il est périmé : c'est la seule fonction que le reste du backend appelle.
- Les données (catalogue, photos, jeu de test) sont décrites dans `data/landmarks/README.md`, la mesure dans
  `evaluation/vision/README.md`.

- `src/api/landmark.py` : l'API REST (voir ci-dessous).
- `src/pipeline/landmark_handler.py` : le traitement d'une photo reçue pendant la conversation.

Ce qui n'est **pas encore branché** : `main.py` ne crée pas `app.state.recognizer` et le runner n'a pas de crochet
`on_image_ready` (fichiers de M5, voir « À brancher par le Membre 5 »). Tant que ce n'est pas fait, l'endpoint
renvoie les exemples fixes de `docs/fixtures`, comme avant.

## API REST

`POST /api/landmark/identify` : une photo en entrée, un `LandmarkResult` (voir `docs/CONTRACTS.md`) en sortie.

| Envoi | Détail |
|---|---|
| Image brute | corps = les octets de l'image, avec `Content-Type: image/jpeg`, `image/png` ou `image/webp` |
| JSON | `{"image": "<base64 ou data URL>", "image_id": "..."}` avec `Content-Type: application/json` |
| Paramètres | `lang` = `fr`, `en` ou `ar` (défaut `en`) : langue des noms ; `image_id` facultatif |

Erreurs : **400** image illisible, requête vide ou JSON invalide ; **413** image de plus de 8 Mo ; **415** type refusé
(le format réel est vérifié après décodage : JPEG, PNG ou WebP seulement).

L'envoi « multipart » n'est pas pris en charge : il demanderait la dépendance `python-multipart`, absente de
`uv.lock`. Exemple :

```
curl -X POST "http://localhost:3001/api/landmark/identify?lang=fr" -H "Content-Type: image/jpeg" --data-binary @photo.jpg
```

`GET /api/landmark` liste les lieux reconnaissables ; `GET /api/landmark/{id}` donne le détail d'un lieu.

Sans reconnaisseur branché, ou avec `MOCK_MODULES=landmark`, l'endpoint renvoie les exemples de `docs/fixtures`
(`?status=uncertain` ou `unknown` choisit l'exemple).

## À brancher par le Membre 5

Dans `src/main.py`, dans `lifespan`, après `init_db()` :

```python
from src.vision import build_recognizer
app.state.recognizer = build_recognizer(config)   # la 1re fois : télécharge CLIP (~600 Mo), construit l'index (~20 s)
```

Dans le runner, pour que la photo envoyée pendant la conversation soit reconnue (à adapter : `task` est propre à
chaque connexion) :

```python
from src.pipeline.landmark_handler import make_image_hook

async def send(session, message, sentence):
    if message is not None:                       # None si l'image était illisible
        await task.queue_frame(OutputTransportMessageFrame(message=message))   # le client reçoit landmark_result
    await task.queue_frames([TTSSpeakFrame(sentence)])                          # l'avatar commente

router.on_image_ready = make_image_hook(recognizer, send)
```

Le handler enregistre aussi le résultat dans `session.landmark` : `session.landmark_hint()` (M2) s'en sert pour que
l'IA parle du bon lieu, ou reste prudente si le statut est `uncertain` ou `unknown`.
Les phrases dites par l'avatar sont **provisoires** (`_SPOKEN` dans `landmark_handler.py`) : M2 les remplacera par
`spoken_messages.py`. Les phrases arabes sont à faire relire.

## Utiliser le reconnaisseur

```python
from src.vision import build_recognizer

recognizer = build_recognizer(config)            # config = src/config.py (facultatif)
result = recognizer.identify(photo_bytes, lang="fr")
result.status      # "recognized", "uncertain" ou "unknown"
result.landmark    # le lieu si "recognized", sinon None
result.top_k       # jusqu'à 5 candidats : id, nom dans la langue demandée, score
```

> **⚠ Pour l'interface (Membre 4) : le score n'est PAS un pourcentage.**
> Un lieu bien reconnu a un score d'environ **0,45 à 0,55**. Un score de 0,45 ne veut pas dire « 45 % de confiance » :
> ne jamais afficher `score × 100 %`. L'interface doit montrer le **statut** (reconnu / incertain / inconnu) et,
> pour « incertain », proposer les 3 premiers lieux **sans pourcentage**. Les exemples de
> `docs/fixtures/landmark_result.*.json` (scores autour de 0,91) ne reflètent pas l'échelle réelle.

## Seuils

Valeurs actuelles, dans `data/landmarks/thresholds.json` (utilisées à la place de celles de `config.py`, qui ne servent
que de repli si le fichier est absent et qui sont sur une autre échelle) :

| Seuil | Valeur | Rôle |
|---|---|---|
| `hi` | 0,4503 | pour être `recognized`, le meilleur lieu doit avoir un score au moins égal à `hi` |
| `margin` | 0,03 | …et au moins `margin` d'avance sur le deuxième lieu |
| `lo` | 0,3985 | en dessous, le statut est `unknown` ; entre `lo` et `hi` (ou si l'avance est trop faible) : `uncertain` |

Comment ils ont été choisis (`evaluation/vision/run_eval.py --write-thresholds`) : politique « modérément stricte »
sur les 422 photos de test (368 de lieux connus, 54 hors liste), avec un score mélangeant les photos de référence et les
phrases de description (poids 2 pour le texte) :
au moins 90 % de bonnes réponses parmi les photos `recognized`, au plus 5 % de photos hors liste `recognized`,
au plus 12 % de photos connues classées `unknown`.

Effet mesuré, sur la moitié des photos qui n'a pas servi à choisir les seuils (170 photos connues, 23 hors liste) :

| | `recognized` | `uncertain` | `unknown` |
|---|---|---|---|
| Photos de lieux connus | 26,5 % (100 % de bonnes réponses) | 57,1 % (le bon lieu est dans le top 3 dans 74 % des cas) | 16,5 % |
| Photos hors liste | 0 % | 13,0 % | 87,0 % |

Ces seuils dépendent du modèle, du poids du texte et des photos de référence : **les recalculer** après tout
changement (`python evaluation/vision/run_eval.py --write-thresholds`).

## Ce que contiendra le rapport (chapitre « Reconnaissance »)

Règle de l'équipe : chaque chiffre du rapport vient d'un script du dépôt, avec sa commande de reproduction.

| Élément du rapport | Contenu | Source |
|---|---|---|
| Méthode | CLIP ViT-B-32 ; un vecteur par photo de référence ; phrases de description ; score mélangé ; trois statuts | ce README, `recognizer.py`, `abstention.py` |
| Données | 37 lieux, 148 photos de référence, 368 photos de test, 54 photos hors liste ; sources et licences ; séparation références / test | `data/landmarks/README.md`, `SOURCES.csv`, `LICENSES.md` |
| Classement | Top-1 54,9 %, Top-3 75,0 %, Top-5 81,2 % | `results/<date>/summary.json` |
| Résultats par lieu et confusions | lieux les mieux et les moins bien reconnus ; confusions fréquentes (deux médersas, deux musées de Marrakech…) | `per_place.csv`, `confusion.csv` |
| Abstention | seuils, politique et tableau des statuts ci-dessus | `summary.json`, `thresholds.json` |
| Détection de l'inconnu | séparation connu / inconnu (AUROC 0,92) ; courbe couverture / risque | `risk_coverage.csv` et `.png` |
| Latence | reconnaissance complète : médiane 226 ms, p95 244 ms (processeur, 30 photos) | `summary.json` |
| Limites | 4 références par lieu ; photos de test avec détails et intérieurs ; lieux de type `city` ; seuils choisis sur les photos de test | `evaluation/vision/README.md` |
| Ablation | photos seules 50,3 % / texte seul 42,9 % / mélange 54,9 % de Top-1 | `ablation.csv`, tableau dans `evaluation/vision/README.md` |

À ajouter avant de les citer dans le rapport :
- Les résultats avec davantage de photos de référence, si cet essai est réalisé.

L'essai d'adaptateur linéaire (Top-1 de 54,9 % à 55,7 % seul, 57,6 % mélangé, non démontrable) est décrit dans
`evaluation/vision/README.md`.

## Construire l'index

Depuis `travel-avatar-backend/` (le premier lancement télécharge les poids du modèle, environ 600 Mo) :

```
python scripts/build_landmark_index.py             # construit si absent ou périmé
python scripts/build_landmark_index.py --rebuild   # force la reconstruction
```

## Ce que les autres peuvent utiliser

- **Les identifiants de `landmarks.json`** (ex. `koutoubia`) : clé de jonction avec le corpus (M2) et les POI
  (M3). Ils sont stables : ne pas en changer sans prévenir M1.
- `LandmarkRegistry.from_file()` pour lire les noms (fr/en/ar), la ville et les coordonnées d'un lieu.
- Le format de résultat est celui de `docs/CONTRACTS.md` (`LandmarkResult`) et des fichiers
  `docs/fixtures/landmark_result.*.json`.

## Lancer les tests

Depuis `travel-avatar-backend/` :

```
uv run pytest tests/vision
```

## Règles de ce module

- Un lieu = un identifiant en minuscules séparées par des tirets (ex. `bab-boujloud`).
- Les photos de **test** (`data/landmarks/eval/`) ne servent **jamais** de référence : sinon les mesures sont fausses.
- Toute image doit avoir une source et une licence libre dans `data/landmarks/SOURCES.csv`.
