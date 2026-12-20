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
- `prompts.py` : phrases CLIP décrivant chaque lieu (le catalogue peut les remplacer via `text_prompts`).
- `abstention.py` : `decide()` donne le statut à partir des scores et des seuils ; `calibrate()` choisit les
  seuils (politique « modérément stricte ») ; `thresholds.json` les enregistre.
- `recognizer.py` : `LandmarkRecognizer.identify(image_bytes, lang)` renvoie un `RecognitionResult` (statut,
  lieu reconnu, 5 meilleurs candidats avec leur score, seuils, durée). `build_recognizer(config)` assemble le tout
  et reconstruit l'index s'il manque ou s'il est périmé : c'est la seule fonction que le reste du backend appelle.
- Les données (catalogue, photos, jeu de test) sont décrites dans `data/landmarks/README.md`, la mesure dans
  `evaluation/vision/README.md`.

Ce qui n'existe **pas encore** : l'endpoint `POST /api/landmark/identify` et le branchement sur le pipeline
(le stub actuel de `src/api/landmark.py` renvoie des exemples fixes).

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

À ajouter avant de les citer dans le rapport :
- **Comparaison photos seules / texte seul / photos + texte** (mesurée pendant la mise au point : 50,3 % / 42,9 % /
  54,9 % de Top-1). Ces chiffres ne sont pas encore produits par un script du dépôt : ajouter une option à
  `run_eval.py` avant de les citer.
- Les résultats avec davantage de photos de référence et avec l'adaptateur, si ces essais sont réalisés.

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
