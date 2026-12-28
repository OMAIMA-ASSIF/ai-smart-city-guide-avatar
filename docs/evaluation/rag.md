# RAG : résultats (Membre 2)

## Protocole
- 50 questions de `data/corpus/qa_gold.jsonl` : 40 avec réponse (20 fr, 15 en, 5 ar)
  et 10 pièges (5 fr, 5 en).
- Corpus de 110 documents sourcés (39 fr, 38 en, 33 ar ; Wikipédia et Wikivoyage),
  découpé en 2635 passages, index Qdrant local `data/qdrant_local`, embeddings
  `intfloat/multilingual-e5-small`.
- Recherche des 4 meilleurs passages (`k=4`) ; le seuil de refus `0,869` s'applique au
  score du meilleur passage : sous le seuil, aucun passage n'est transmis et le modèle
  doit répondre « je ne sais pas ». Au-dessus, les 4 passages sont transmis.
- Le juge est le modèle générateur, interrogé en JSON (`refused`, `correct`, `faithful`).
  Chaque question évaluée consomme 2 requêtes Groq (génération + juge).
- **Quota Groq** : le plan gratuit limite chaque modèle à 100 requêtes par jour. Le
  28 décembre 2026, `openai/gpt-oss-120b` a atteint la limite après q025 ; q001–q025
  sont évaluées avec `openai/gpt-oss-120b` et q026–q050 (anglais, arabe, pièges) avec
  `openai/gpt-oss-20b`, même protocole. Chaque ligne d'`answers.jsonl` porte le champ
  `model`.

Le script évalue la recherche et la génération écrite, pas l'agent vocal complet.

## Reproduction

Depuis `travel-avatar-backend/` (détails dans `evaluation/rag/README.md`) :

```powershell
.\.venv-m2\Scripts\python.exe scripts/ingest_corpus.py --rebuild --qdrant data/qdrant_local
.\.venv-m2\Scripts\python.exe evaluation/rag/calibrate.py --qdrant data/qdrant_local
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --modes rag --model openai/gpt-oss-120b --pause 0 --qdrant data/qdrant_local --out evaluation/rag/results/final
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --modes rag --model openai/gpt-oss-20b --pause 0 --qdrant data/qdrant_local --out evaluation/rag/results/final
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --report-only --out evaluation/rag/results/final
```

Le dossier `--out` est repris automatiquement (une relance ne refait pas les lignes
déjà présentes) ; `--report-only` régénère `summary.md` sans appel API. Les résultats
détaillés sont dans `evaluation/rag/results/final/answers.jsonl` et `summary.md`.

Sur q032, `openai/gpt-oss-20b` a tenté d'appeler `search_knowledge` malgré la consigne
d'évaluation ; le script a relancé la requête avec un rappel explicite « aucun outil »
(une seule question concernée).

## Choix du seuil de refus (score du meilleur passage)
| Seuil | Pièges sous le seuil | Vraies questions conservées |
|---|---|---|
| 0,35 | 0/10 | 40/40 |
| 0,850 | 5/10 | 39/40 |
| 0,869 (retenu) | 8/10 | 38/40 |
| 0,885 | 10/10 | 30/40 |

Le seuil `0,869` est placé dans l'écart entre le dernier piège sous le seuil (qt04,
0,868) et les premières vraies questions au-dessus (q013 et q014, 0,870). Les deux
pièges qui passent le seuil sont qt03 et qt05 (0,884) ; les deux vraies questions
écartées sont q009 (0,858) et q040 (0,840).

## Résultats du mode rag (50 questions)
| Mesure | rag |
|---|---|
| Questions évaluées | 50 |
| Réponses correctes | 38/40 (95 %) |
| Refus corrects (pièges) | 9/10 (90 %) |
| Refus à tort | 2/40 (5 %) |
| Fidélité aux passages | 40/40 (100 %) |
| Citation du bon document | 32/38 (84 %) |
| recall@4 | 39/40 (98 %) |
| Correctes, français | 19/20 (95 %) |
| Correctes, anglais | 15/15 (100 %) |
| Correctes, arabe | 4/5 (80 %) |

- Refus à tort : q009 (score 0,858) et q040 (score 0,840, question arabe).
- Seul piège non refusé : qt05 (restaurant « ce soir ») ; le modèle recommande un
  établissement tiré d'une fiche Wikivoyage mise à jour en juin 2020.
- recall@4 : q020 est la seule question dont le document attendu est absent du top 4.
- Fidélité : mesurée sur les 40 lignes qui ont des passages (38 réponses et 2 pièges
  qui ont reçu des passages, qt03 et qt05).
- La latence médiane affichée par le script (6,82 s) n'est pas retenue : elle inclut
  les attentes liées au quota Groq et ne mesure pas la performance du RAG.

## Comparatif llm_only / web / rag (10 questions)
Comparatif en cours de mesure (quota Groq) : 18 lignes sur 20 pour `llm_only` et `web`
dans `evaluation/rag/results/comparatif-10/` ; les lignes `rag` et `summary.md` seront
ajoutées dans un commit ultérieur.

## Questions arabes (q036–q040)
Les 5 questions arabes portent sur le corpus arabe (33 documents). Scores du meilleur
passage : q036 0,895 ; q037 0,921 ; q038 0,913 ; q039 0,896 ; q040 0,840.

| Question | Attendu | Réponse | Résultat |
|---|---|---|---|
| q036 — hauteur de la mosquée Koutoubia | 77 m | 77 m, cite le bon document | correcte |
| q037 — fondation de l'université Al Quaraouiyine | 859 | 859, cite le bon document | correcte |
| q038 — hauteur du minaret de la mosquée Hassan II | 210 m | 210 m, cite le bon document | correcte |
| q039 — ville de la kasbah des Oudayas | Rabat | Rabat, cite le bon document | correcte |
| q040 — redécouverte des tombeaux saadiens | 1917 | « لا أعرف » (refus) | refus à tort (score 0,840) |

## Vérification manuelle du juge
Les 50 lignes `rag` ont été relues par rapport aux passages et aux faits attendus :
**0 désaccord** constaté avec le juge sur `refused`, `correct` et `faithful`.

Points vérifiés :
- 6 citations sans le bon document (`cite=False`) : q003, q006, q008, q012, q020 et
  q031. Toutes sont réelles : le modèle cite un passage d'un autre document que le
  document attendu. Pour q031, la date (1917) est correcte mais provient de la page
  Marrakech de Wikivoyage, pas de la page Saadian Tombs attendue.
- q040 : le refus est bien un refus à tort (le fait est dans le corpus, mais le
  meilleur passage est sous le seuil).
- qt05 : le juge a bien vu que le modèle n'a pas refusé et a recommandé un restaurant.
- qt03 : refus correct malgré 4 passages transmis (le numéro de téléphone demandé n'y
  est pas).

## Limites
- Le juge est le même modèle que le générateur (`openai/gpt-oss-120b` pour q001–q025,
  `openai/gpt-oss-20b` pour q026–q050) : il n'est pas indépendant. La relecture humaine
  porte sur 50 lignes et les champs du juge, pas sur une notation complète.
- Le run final mêle deux modèles pour raison de quota : la partie anglaise, arabe et
  pièges (q026–q050) est évaluée avec `openai/gpt-oss-20b`. Le comparatif `llm_only` /
  `web` ne porte que sur 10 questions, avec ce même modèle.
- Seuil calibré et évalué sur le même jeu de 50 questions : les 8/10 pièges refusés et
  les 38/40 vraies questions conservées sont optimistes par construction ; un jeu tenu
  à l'écart serait nécessaire pour généraliser.
- q009 et q040 sont des refus à tort connus, qt05 un piège accepté : le seuil `0,869`
  est un compromis, pas une séparation parfaite.
- La correction du seuil (appliqué au meilleur passage, puis les 4 passages transmis)
  a été faite pendant l'évaluation ; q013 a aussi été corrigée avant le run final
  (1917 = début de la restauration).
- L'évaluation est écrite : elle ne couvre ni le STT/TTS, ni la conversation WebRTC
  complète. La voix arabe a été vérifiée par un appel direct à l'API Cartesia (HTTP
  200, `audio/mpeg` généré) mais sans écoute humaine.
- La détection automatique de langue met à jour la session, le prompt, l'indice de
  reconnaissance et le nettoyage TTS, mais les services STT/TTS sont créés à la
  connexion et ne changent pas en cours de session.
- Les phrases arabes (prompts, indices, phrases parlées) doivent être relues par un
  locuteur natif.
