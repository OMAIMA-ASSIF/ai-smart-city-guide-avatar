# Évaluation de la reconnaissance de lieux

## Protocole

- **Photos de test** : `data/landmarks/eval/` (réponses dans `labels.csv`). 368 photos de lieux de la liste
  (`in_domain`) et 54 photos hors liste (`out_of_domain`, bonne réponse : « inconnu »).
- **Aucune fuite** : ces photos ne servent jamais de référence (un test automatique vérifie qu'aucune n'est
  proche d'une photo de `refs/`).
- **Score d'un lieu** : `(similarité avec ses photos de référence + 2 × similarité avec ses phrases de description) / 3`
  (CLIP ViT-B-32). Le poids 2 du texte a été choisi sur ces photos : il passe le Top-1 de 50 % à 55 %
  (voir l'ablation ci-dessous).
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
| `ablation.csv` | Top-1/3/5 et AUROC selon la part donnée au texte (photos seules, texte seul, mélanges) |
| `risk_coverage.csv` (+ `.png`) | Pour chaque seuil : part des photos acceptées, précision, photos inconnues acceptées |

## Ablation : photos de référence ou texte ?

Mêmes 368 photos de test et mêmes vecteurs CLIP ; seul le mélange des deux scores change
(`recognizer.component_scores`).

| Variante | Top-1 | Top-3 | Top-5 | AUROC connu / inconnu |
|---|---|---|---|---|
| Photos de référence seules | 50,3 % | 68,2 % | 77,7 % | 0,906 |
| Texte seul | 42,9 % | 64,9 % | 78,8 % | 0,916 |
| Mélange, poids du texte 0,5 | 52,2 % | 73,9 % | 79,9 % | 0,915 |
| Mélange, poids du texte 1 | 53,3 % | 75,8 % | 80,7 % | 0,919 |
| **Mélange, poids du texte 2 (utilisé)** | **54,9 %** | 75,0 % | 81,2 % | 0,920 |
| Mélange, poids du texte 4 | 53,5 % | 75,8 % | 82,3 % | 0,920 |

À retenir : les deux sources se complètent (le mélange gagne environ 5 points de Top-1 sur les photos seules et 12
sur le texte seul). Entre les poids 1 et 4 l'écart reste de 1 à 2 points : le choix du poids 2 n'est pas critique.
Le poids a été choisi sur ces mêmes photos de test, donc l'écart est un peu optimiste.

## Limites à garder en tête

- Seulement 4 photos de référence par lieu ; plus de références devrait améliorer le Top-1.
- Les photos de test viennent de Wikimedia Commons : elles contiennent aussi des intérieurs et des détails.
- Les lieux de type `city` et les lieux qui se ressemblent (deux médersas, deux musées de Marrakech, deux portes)
  se confondent entre eux.
