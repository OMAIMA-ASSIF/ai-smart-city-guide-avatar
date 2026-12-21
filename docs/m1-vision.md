# Membre 1 : reconnaissance de lieux à partir d'une photo

Document final du module `vision` (`travel-avatar-backend/src/vision/`). Le détail technique se trouve dans
`travel-avatar-backend/src/vision/README.md` (module), `travel-avatar-backend/evaluation/vision/README.md`
(évaluation) et `travel-avatar-backend/data/landmarks/README.md` (données).

## 1. Rôle

Quand l'utilisateur envoie la photo d'un lieu, le module répond avec l'un de trois statuts :

| Statut | Sens | Ce que fait le reste de l'application |
|---|---|---|
| `recognized` | un lieu se détache nettement | l'avatar le nomme et le RAG répond sur ce lieu |
| `uncertain` | plusieurs lieux sont proches | on propose les trois premiers et l'utilisateur choisit |
| `unknown` | aucun lieu de la liste ne ressemble | on le dit, sans inventer de lieu |

Le module ne fait aucun entraînement : CLIP (OpenCLIP ViT-B-32) est utilisé tel quel, en local et sans coût.

## 2. Fonctionnement

1. La photo est transformée en un vecteur de 512 nombres par CLIP.
2. Pour chaque lieu, deux scores sont calculés puis mélangés :
   - la ressemblance avec ses photos de référence (la meilleure) ;
   - la ressemblance avec des phrases de description construites à partir de son nom et de sa ville.
   `score = (photos + 2 × texte) / 3`.
3. `abstention.decide` compare le meilleur score à deux seuils et à l'écart avec le deuxième lieu, et en tire le statut.
   Les seuils (`hi` 0,4503, `lo` 0,3985, écart 0,03) sont dans `data/landmarks/thresholds.json`.

Le score n'est pas un pourcentage : un bon résultat tourne autour de 0,45 à 0,55. Il ne doit pas être affiché comme tel.

## 3. Données

- 37 lieux (31 monuments, 5 villes, 1 site naturel), dont 13 à Marrakech, avec nom en français, anglais et arabe,
  coordonnées vérifiées (Wikidata et OpenStreetMap) et identifiant de ville.
- 148 photos de référence (4 par lieu), 368 photos de test de lieux connus et 54 photos hors liste.
- Photos de Wikimedia Commons uniquement, sous licence libre (CC BY, CC BY-SA, CC0, domaine public ; jamais NC ni ND).
  Auteur, licence et adresse de chaque photo sont dans `data/landmarks/SOURCES.csv` et `LICENSES.md`.
- Les photos de test ne servent jamais de référence : un test automatique vérifie qu'aucune n'est proche d'une référence.

## 4. Résultats

Mesurés avec `python evaluation/vision/run_eval.py` sur les 368 photos de lieux connus et les 54 hors liste
(CLIP ViT-B-32, processeur).

**Classement** : Top-1 54,9 %, Top-3 75,0 %, Top-5 81,2 %.

**Photos ou texte ?** (mêmes photos, seul le mélange change)

| Variante | Top-1 | Top-3 | Top-5 | AUROC connu / inconnu |
|---|---|---|---|---|
| Photos de référence seules | 50,3 % | 68,2 % | 77,7 % | 0,906 |
| Texte seul | 42,9 % | 64,9 % | 78,8 % | 0,916 |
| **Mélange (poids du texte 2)** | **54,9 %** | 75,0 % | 81,2 % | 0,920 |

**Statuts**, avec des seuils choisis sur une moitié des photos et mesurés sur l'autre (sans optimisme) :

| Photos de lieux connus | Part |
|---|---|
| reconnues (toutes correctes) | 26,5 % |
| incertaines (le bon lieu est dans les trois propositions dans 74 % des cas) | 57,1 % |
| rejetées comme inconnues | 16,5 % |

| Photos hors liste | Part |
|---|---|
| reconnues à tort | 0,0 % |
| incertaines | 13,0 % |
| rejetées | 87,0 % |

**Latence** d'une reconnaissance complète : de 120 à 230 ms en médiane selon l'exécution, sur processeur, sans carte graphique.

Le module est volontairement prudent : mieux vaut proposer trois lieux que nommer un mauvais lieu. Les photos hors liste
ne sont jamais reconnues à tort, au prix de beaucoup de photos connues classées « incertaines ».

## 5. Intégration

- `POST /api/landmark/identify` : image brute (JPEG, PNG, WebP) ou JSON en base64 ; paramètres `lang` et `image_id`.
  Erreurs : 400 (image illisible ou vide), 413 (plus de 8 Mo), 415 (format non géré, vérifié en décodant l'image).
  Pas de `multipart/form-data` : `python-multipart` n'est pas dans `uv.lock`.
- `GET /api/landmark` et `GET /api/landmark/{id}` : catalogue des 37 lieux.
- `src/pipeline/landmark_handler.py` : pour une photo reçue pendant la conversation, reconnaît le lieu, le range dans
  `session.landmark` pour le RAG, construit le message `landmark_result` et la phrase que l'avatar prononce.
- Tant que `app.state.recognizer` n'existe pas, l'endpoint renvoie les fixtures comme avant : l'interface n'est pas cassée.

## 6. Ce qui reste à faire par les autres membres

| Qui | Quoi |
|---|---|
| Membre 5 | dans `main.py` : `app.state.recognizer = build_recognizer(config)` ; dans le runner : `router.on_image_ready = make_image_hook(...)`. Le code est dans `src/vision/README.md`. Corriger aussi `.gitattributes`, encodé en UTF-16, donc ignoré par Git. |
| Membre 2 | remplacer les phrases parlées provisoires de `landmark_handler.py` par `spoken_messages.py` ; faire relire les phrases en arabe |
| Membre 3 | utiliser les mêmes `city_id` que `data/landmarks/landmarks.json` (`marrakech`, `fes`, `rabat`, `meknes`, `casablanca`, `essaouira`, `chefchaouen`, `ouarzazate`, `azilal`) pour que ses lieux et les lieux reconnus se retrouvent ; demander à Membre 1 d'en ajouter si besoin |
| Membre 4 | ne pas afficher `score` en pourcentage ; s'appuyer sur `status` |

## 7. Limites

- 4 photos de référence par lieu : plus de photos devrait améliorer le Top-1.
- Les photos de test viennent de Wikimedia Commons et contiennent des détails et des intérieurs ; des photos de
  téléphone prises par des visiteurs peuvent donner d'autres résultats.
- Les lieux qui se ressemblent se confondent : deux médersas, deux musées de Marrakech, deux portes. Les moins bien
  reconnus sont `kasbah-oudaya`, `madrasa-ben-youssef` (1 photo sur 10), `hassan-ii-mosque` (1 sur 8).
- Les villes entières (type `city`) sont difficiles à reconnaître à partir d'une photo.
- Le poids du texte et les seuils ont été choisis sur les photos de test.

## 8. Essai non retenu : adaptateur linéaire

Une sonde linéaire entraînée sur les photos de référence a donné 55,7 % de Top-1 seule et 57,6 % mélangée au score
actuel, contre 54,9 %. Avec 38 photos qui changent de résultat (24 gagnées, 14 perdues), l'écart n'est pas démontrable.
Elle n'est donc pas intégrée (voir `evaluation/vision/README.md`).

## 9. Reproduire

Depuis `travel-avatar-backend/` :

```
python scripts/build_landmark_index.py                    # construit l'index (premier lancement : télécharge CLIP, ~600 Mo)
python evaluation/vision/run_eval.py                      # mesures, ablation, résultats dans evaluation/vision/results/<date>/
python evaluation/vision/run_eval.py --write-thresholds   # recalcule aussi les seuils
pytest -m "not slow"                                      # 129 tests rapides
pytest -m slow                                            # 5 tests avec le vrai modèle
```

## 10. Fiche de contribution (Membre 1)

Auteure : Aicha ZEROUAL. Un sujet par branche, une pull request par branche, fusion dans `develop`.

| PR | Branche | Contenu |
|---|---|---|
| 6 | `feat/m1-registry` | catalogue de 37 lieux ; registre et validation ; collecte des photos (script, filtres, licences, doublons) ; jeu de test et photos hors liste |
| 7 | `feat/m1-embedder-index` | embedder CLIP ; index des photos de référence (reconstruit tout seul s'il est périmé) ; script `build_landmark_index.py` |
| 8 | `feat/m1-recognizer` | reconnaisseur (photos + texte) ; trois statuts ; seuils calibrés avec une politique « modérément stricte » ; script d'évaluation et résultats |
| 9 | `feat/m1-api-handler` | endpoint `/api/landmark/identify`, catalogue, handler de photo du pipeline, phrases parlées provisoires (fr, en, ar), 30 tests |
| 10 | `feat/m1-ablation` | comparaison photos seules / texte seul / mélange, reproductible par script |
| 11 | `feat/m1-adapter` | essai d'un adaptateur linéaire, documenté comme non retenu |

Livrables : 37 lieux, 148 photos de référence, 422 photos de test, 3 statuts, 1 endpoint, 1 handler, 1 script d'évaluation,
1 ablation, des READMEs de module, de données et d'évaluation, et 91 tests pour le module dans `tests/vision` (dont 5 avec le vrai modèle).
