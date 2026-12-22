# Évaluation du planificateur M3

## Résultats du 22 décembre 2026

Sur dix scénarios, M3 programme **43 visites sur 13 des 14 journées**. Le contrôle indépendant des horaires et des trajets ne détecte aucune violation des contraintes dures pour M3. Une journée reste vide, faute de candidat admissible dans le scénario d’accessibilité stricte.

À lieux identiques pour chaque journée, M3 cumule **783 minutes de trajet**, contre 937 pour l’ordre alphabétique des identifiants et 925 pour l’ordre proposé par le LLM. La réduction est de **154 minutes (16,44 %)** face à l’ordre alphabétique et de **142 minutes (15,35 %)** face au LLM. Chaque pourcentage utilise le temps de la méthode comparée comme dénominateur.

## Résultats par scénario

Les durées sont exprimées en minutes et incluent les transferts interurbains. Les chiffres en exposant signalent les ordres qui dépassent le budget de temps journalier.

| Scénario | Visites | Jours vides | M3 | Alphabétique | LLM |
|---|---:|---:|---:|---:|---:|
| `rabat-history` | 4 | 0 | 46 | 67 | 46 |
| `fes-short` | 1 | 0 | 0 | 0 | 0 |
| `marrakech-relaxed` | 6 | 0 | 57 | 84¹ | 81¹ |
| `fes-two-days` | 4 | 0 | 21 | 21 | 21 |
| `step-free-only` | 0 | 1 | 0 | 0 | 0 |
| `multi-city` | 11 | 0 | 360 | 402 | 379 |
| `mixed-rail` | 10 | 0 | 275 | 321¹ | 355¹ |
| `walking-limit` | 2 | 0 | 2 | 2 | 2 |
| `rare-interest` | 1 | 0 | 0 | 0 | 0 |
| `conflicting-request` | 4 | 0 | 22 | 40 | 41 |
| **Total** | **43** | **1** | **783** | **937** | **925** |

¹ Les deux ordres de référence dépassent le budget dans les scénarios Marrakech à rythme détendu et transport mixte. Les totaux ci-dessus incluent ces ordres pour mesurer leur coût. Sur les huit scénarios où les trois ordres respectent les contraintes contrôlées, les temps cumulés sont de **451 min pour M3, 532 min pour l’ordre alphabétique et 489 min pour le LLM**.

### Deux exemples

- À Rabat, le planificateur propose quatre visites et couvre l’intérêt historique demandé. M3 et le LLM totalisent chacun 46 minutes de trajet, contre 67 pour l’ordre alphabétique.
- Pour le trajet mixte Marrakech–Casablanca, les dix visites impliquent 275 minutes de déplacement avec M3. Les ordres alphabétique et LLM demandent respectivement 321 et 355 minutes et dépassent tous deux le budget journalier.

## Méthode et limites

Le moteur choisit les lieux de chaque journée. Les trois ordres utilisent les mêmes lieux, le même point de départ éventuel et la même matrice de coûts. Le LLM reçoit les préférences, la date, les identifiants triés, les noms et les coordonnées. Il ne reçoit ni le classement de M3 ni un outil de calcul. La comparaison porte uniquement sur l’ordonnancement. Elle ne mesure ni la sélection libre des lieux par un agent ni la qualité de la narration.

Le calcul utilise Haversine hors ligne, les poids par défaut et la matrice interurbaine du dépôt. Les durées sont des estimations. Sans point de départ fourni, le trajet jusqu’à la première visite ne compte pas. Le contrôle vérifie notamment la cohérence du planning, les fermetures, les exclusions, les pauses, la marche, les transferts et les budgets de temps.

- **Intérêts.** Un intérêt sur les deux explicitement demandés est couvert. L’histoire à Rabat est satisfaite, l’artisanat à Chefchaouen ne l’est pas.
- **Accessibilité.** Le scénario strict ne produit aucune visite. Une information inconnue ne suffit pas pour admettre un lieu sans marches. Ce résultat concerne les candidats du scénario.
- **Conflit de préférences.** Le lieu `fes-borj-nord` est à la fois demandé et exclu. L’exclusion prévaut et le lieu figure dans `missing_must_see`.

Le catalogue précédent donnait 26 visites et trois journées vides. Les lieux retenus ont changé avec le catalogue. L’écart entre les deux versions ne mesure donc pas à lui seul un changement de performance du solveur.

## Reproduction hors ligne

Depuis `travel-avatar-backend`, avec les dépendances du projet installées, exécuter la commande suivante.

```sh
python evaluation/planner/run_eval.py --out evaluation/planner/results/replay
```

Le départ simulé est fixé au mardi 22 décembre 2026. Le script mesure sept appels à `plan()` par scénario après chargement du catalogue. Les médianes vont de 0,501 à 8,921 ms lors de la capture initiale et de 0,427 à 8,525 ms lors de la relecture hors ligne. Ces mesures excluent les appels réseau. Les deux exécutions produisent les mêmes valeurs pour toutes les colonnes du CSV sauf `median_ms`.

Le script relit les [ordres Groq enregistrés](../../travel-avatar-backend/evaluation/planner/llm_orders.json). Si les arrêts changent, une nouvelle capture est nécessaire pour comparer les mêmes lieux. Avec une clé Groq, ajouter `--capture-llm --llm-orders nouveau-resultat.json` à la commande pour interroger le modèle configuré `openai/gpt-oss-120b`. Une nouvelle génération peut produire un classement différent.

[Scénarios d’entrée](../../travel-avatar-backend/evaluation/planner/scenarios.json) · [Résultats du 22 décembre](../../travel-avatar-backend/evaluation/planner/results/2026-12-22/scenarios.csv) · [Capture LLM du 22 décembre](../../travel-avatar-backend/evaluation/planner/results/2026-12-22/llm_orders.json) · [Ancienne évaluation du 21 décembre](../../travel-avatar-backend/evaluation/planner/results/2026-12-21/scenarios.csv)
