# RAG : résultats (Membre 2)

## Choix du seuil de refus (mesuré, score du meilleur passage)
| Seuil | Pièges refusés | Vraies questions conservées |
|---|---|---|
| 0,35 | 0/10 | 40/40 |
| 0,850 | 5/10 | 35/40 |
| 0,869 (retenu) | 8/10 | 34/40 |
| 0,885 | 10/10 | 27/40 |

À 0,869, les 5 questions en arabe sont sous le seuil, ainsi que q009.

## Comparaison llm_only / web / rag
À remplir avec `evaluation/rag/results/<date>/summary.md` (indiquer la date).

## Vérification manuelle du juge
À remplir : nombre de réponses relues et nombre de désaccords.

## Exemples de réponses sourcées
À remplir : 3 exemples tirés de `answers.jsonl`, dont un refus.

## Limites
Pas de document en arabe. Seuil calibré et évalué sur le même jeu.
