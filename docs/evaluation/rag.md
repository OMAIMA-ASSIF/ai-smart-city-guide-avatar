# RAG : résultats (Membre 2)

## Protocole
50 questions de `data/corpus/qa_gold.jsonl` (40 avec réponse, 10 pièges), corpus de 77 documents
(fr, en), embeddings `intfloat/multilingual-e5-small`, modèle `openai/gpt-oss-120b`.
Le script évalue la recherche et la génération, pas l'agent vocal complet.

    python evaluation/rag/run_eval.py --modes rag --out evaluation/rag/results/apres-seuil

## Choix du seuil de refus (score du meilleur passage)
| Seuil | Pièges sous le seuil | Vraies questions conservées |
|---|---|---|
| 0,35 | 0/10 | 40/40 |
| 0,850 | 5/10 | 35/40 |
| 0,869 (retenu) | 8/10 | 34/40 |
| 0,885 | 10/10 | 27/40 |

## Comparaison llm_only / web / rag
| Mesure | llm_only | web | rag |
|---|---|---|---|
| Réponses correctes | en attente | en attente | 33/40 (82 %) |
| Refus corrects (pièges) | en attente | en attente | 9/10 (90 %) |
| Refus à tort | en attente | en attente | 7/40 (18 %) |
| Fidélité aux passages | sans objet | en attente | 36/36 (100 %) |
| Citation du bon document | sans objet | sans objet | 30/34 (88 %) |
| recall@4 | sans objet | sans objet | 39/40 (98 %) |
| Correctes, français | en attente | en attente | 18/20 |
| Correctes, anglais | en attente | en attente | 15/15 |
| Correctes, arabe | en attente | en attente | 0/5 |

Latence non retenue : la mesure peut inclure les attentes liées au quota Groq.

## Correction apportée pendant l'évaluation
Le seuil était appliqué à chaque passage : le modèle ne recevait parfois que l'introduction.
Il s'applique maintenant au meilleur passage, puis les 4 sont transmis (q031 est passée de
refus à réponse correcte).

## Vérification manuelle du juge
À remplir : nombre de réponses relues et nombre de désaccords.

## Limites
- Le juge est le même modèle que le générateur.
- Seuil calibré et évalué sur le même jeu de questions.
- Les 5 questions en arabe sont refusées : aucun document arabe dans le corpus évalué.
- q013 : question corrigée après ce score (1917 = début de la restauration).
- qt05 (piège non refusé) : une adresse de guide est présentée comme actuelle.
