# Données de reconnaissance de lieux (Membre 1)

## Contenu

```
data/landmarks/
├── landmarks.json          catalogue : 37 lieux (id, noms fr/en/ar, ville, coordonnées, type, Wikidata)
├── refs/<id>/NN.jpg        photos de REFERENCE (4 par lieu) : ce à quoi on compare une photo reçue
├── eval/
│   ├── in_domain/<id>/     photos de TEST (10 par lieu, 8 pour hassan-ii-mosque)
│   ├── out_of_domain/      54 photos hors liste : la bonne réponse est « unknown »
│   └── labels.csv          réponses attendues : path, label, split
├── thresholds.json         seuils hi / lo / margin calculés par evaluation/vision/run_eval.py --write-thresholds
├── index/landmarks.npz     index des photos de référence (généré, ignoré par Git)
├── SOURCES.csv             source, auteur et licence de chaque image
├── LICENSES.md             version lisible de SOURCES.csv
├── commons_categories.json catégorie Wikimedia Commons utilisée pour chaque lieu
└── exclude_titles.txt      images écartées après relecture visuelle, avec la raison
```

Le script `scripts/fetch_landmark_images.py` reconstruit les images à partir de Wikimedia Commons.

## Règles à respecter

1. **Références et test ne se mélangent jamais.** Une photo de `eval/` ne doit pas apparaître dans `refs/`
   (un test vérifie qu'il n'y a pas de quasi-doublon entre `refs/`, `eval/in_domain/` et `eval/out_of_domain/`).
2. **Pas d'image sans licence.** Seules les licences CC BY, CC BY-SA, CC0 et domaine public sont acceptées,
   jamais NC ni ND. L'auteur doit être crédité (voir `LICENSES.md`).
3. **Les identifiants sont stables.** Les membres M2 et M3 s'appuient dessus.

## Origine des données

- **Coordonnées et noms** : Wikidata, recoupés avec OpenStreetMap. Pour Menara, Aït Benhaddou et Volubilis, le
  point choisi est celui d'OpenStreetMap (le lieu visité, pas le centre de la commune ou du jardin).
- **Photos** : Wikimedia Commons, catégorie par lieu. Chaque lot a été relu à l'œil ; les gravures, scans de
  livres, selfies, plaques et gros plans les plus nets ont été écartés (`exclude_titles.txt`).

## Limites connues

- **`hassan-ii-mosque`** : seulement 8 photos de test (la catégorie Commons est très petite). Exception
  déclarée dans `tests/vision/test_dataset.py`.
- **Les lieux de type `city`** (Essaouira, Meknes, Rabat, Chefchaouen, Fes el-Bali) sont hétérogènes par nature
  (rues, marchés, vues générales) : la reconnaissance y sera moins fiable.
- **Détails** : certains lieux (Al-Attarine, Bahia, musées) contiennent des photos d'intérieur ou de détails.
- **Photos de test de lieux voisins** (Hassan Tower et Mausolée Mohammed V par exemple) peuvent se ressembler.

## Reconstruire les images

Depuis `travel-avatar-backend/` (Pillow et un accès réseau sont nécessaires) :

```
python scripts/fetch_landmark_images.py                 # tout
python scripts/fetch_landmark_images.py --only koutoubia --skip-ood
python scripts/fetch_landmark_images.py --only-ood      # seulement les photos hors liste
```

L'API de Wikimedia limite le débit : le script fait des pauses et réessaie. La sélection est déterministe,
mais elle dépend de l'état de Commons : relancer plus tard peut donner d'autres photos.

## Ajouter un lieu

1. Trouver sa fiche Wikidata et sa catégorie Commons (au moins une trentaine de photos libres).
2. L'ajouter à `landmarks.json` et à `commons_categories.json`.
3. `python scripts/fetch_landmark_images.py --only <id> --skip-ood`, puis relire les photos à l'œil.
4. Lancer `pytest tests/vision`.
