# Module `vision` : reconnaissance de lieux (Membre 1)

Ce module doit permettre de **reconnaître un lieu à partir d'une photo**, avec la possibilité de **s'abstenir**
quand il n'est pas sûr. Il appartient au Membre 1 : les autres membres n'ont pas à modifier ces fichiers
(passer par une pull request relue par M1).

## Où en est-on

| # | Branche | Contenu | État |
|---|---|---|---|
| 1 | `feat/m1-registry` | Catalogue des lieux (`landmarks.json`), code de chargement et de vérification, photos de référence, jeu de test et jeu « hors liste » | fait |
| 2 | `feat/m1-embedder-index` | Calcul des embeddings CLIP et index de recherche | fait |
| 3 | `feat/m1-recognizer` | Score, seuils et trois statuts (`recognized`, `uncertain`, `unknown`) | à faire |
| 4 | `feat/m1-api-handler` | `POST /api/landmark/identify` et branchement sur le pipeline | à faire |
| 5 | `feat/m1-extend-adapter` | Plus de lieux, adaptateur léger (optionnel) | à faire |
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
- Les données (catalogue, photos, jeu de test) sont décrites dans `data/landmarks/README.md`.

Ce qui n'existe **pas encore** : les seuils d'abstention et les trois statuts, l'endpoint
`POST /api/landmark/identify` (le stub actuel de `src/api/landmark.py` renvoie des exemples fixes).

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
