# Évaluation de la reconnaissance de lieux

## Protocole

- **Photos de test** : `data/landmarks/eval/` (réponses dans `labels.csv`). 368 photos de lieux de la liste
  (`in_domain`) et 54 photos hors liste (`out_of_domain`, bonne réponse : « inconnu »).
- **Aucune fuite** : ces photos ne servent jamais de référence (un test automatique vérifie qu'aucune n'est
  proche d'une photo de `refs/`).
- **Score d'un lieu** : `(similarité avec ses photos de référence + 2 × similarité avec ses phrases de description) / 3`
  (CLIP ViT-B-32). Le poids 2 du texte a été choisi sur ces photos : il passe le Top-1 de 50 % à 55 %.
- **Statuts** (`src/vision/abstention.py`) : `unknown` si le score est sous `lo` ; `recognized` si le score atteint
  `hi` avec au moins `margin` d'avance sur le 2ᵉ lieu ; `uncertain` sinon (on propose les 3 premiers lieux).
- **Politique « modérément stricte »** pour choisir les seuils : au moins 90 % de bonnes réponses parmi les photos
  « reconnues » ; au plus 5 % de photos hors liste « reconnues » ; au plus 12 % de photos connues rejetées comme
  « inconnues ».
- **Vérification sans optimisme** : les seuils sont choisis sur une moitié des photos (coupe stable par hachage du
  chemin) et les statuts mesurés sur l'autre moitié. Les seuils finaux, écrits dans `data/landmarks/thresholds.json`,
  sont calculés sur toutes les photos ; les chiffres obtenus avec eux sur ces mêmes photos sont donc plus beaux que la réalité.

## Reproduire

Depuis `travel-avatar-backend/` (le premier lancement télécharge CLIP, environ 600 Mo) :

```
python evaluation/vision/run_eval.py                      # mesures seules
python evaluation/vision/run_eval.py --write-thresholds   # recalcule et écrit data/landmarks/thresholds.json
```

Il faut refaire `--write-thresholds` à chaque changement de photos de référence, de modèle, de poids du texte ou
de politique.

## Fichiers produits (`evaluation/vision/results/<date>/`)

| Fichier | Contenu |
|---|---|
| `summary.json` | Tous les chiffres : Top-1/3/5, AUROC connu/inconnu, statuts, seuils, latence |
| `per_place.csv` | Top-1/3/5 pour chaque lieu, du moins bien au mieux reconnu |
| `confusion.csv` | Matrice de confusion (lieu réel en ligne, lieu prédit en colonne) |
| `predictions.csv` | Pour chaque photo : lieux 1 et 2, scores, statut final |
| `risk_coverage.csv` (+ `.png`) | Pour chaque seuil : part des photos acceptées, précision, photos inconnues acceptées |

## Limites à garder en tête

- Seulement 4 photos de référence par lieu ; plus de références devrait améliorer le Top-1.
- Les photos de test viennent de Wikimedia Commons : elles contiennent aussi des intérieurs et des détails.
- Les lieux de type `city` et les lieux qui se ressemblent (deux médersas, deux musées de Marrakech, deux portes)
  se confondent entre eux.
