# Évaluation du planificateur M3

Sur dix scénarios, le planificateur propose **26 visites sur 11 des 14 journées**. Les trois journées vides comptent dans les résultats. Les dix scénarios respectent les contraintes dures contrôlées, y compris celui où le planificateur s’abstient complètement.

## Comparaison des trajets

Durées estimées en minutes, transferts interurbains inclus. Pour chaque journée, les trois méthodes utilisent les mêmes lieux et le même point de départ. L’ordre naïf est l’ordre alphabétique des identifiants. Le LLM reçoit les identifiants triés, les noms, les coordonnées, les préférences et la date, sans outil de calcul ni indication de l’ordre choisi par le solveur.

| Scénario | Visites | Jours vides | M3 | Naïf | LLM seul |
|---|---:|---:|---:|---:|---:|
| Rabat, histoire | 2 | 0 | 120 | 120 | 120 |
| Fès, 30 minutes | 1 | 0 | 0 | 0 | 0 |
| Marrakech, rythme détendu | 3 | 0 | 21 | 28 | 28 |
| Fès, deux jours | 4 | 0 | 21 | 21 | 21 |
| Accès sans marches obligatoire | 0 | 1 | 0 | 0 | 0 |
| Fès et Rabat | 7 | 1 | 317 | 338 | 336 |
| Marrakech et Casablanca, transport mixte | 3 | 1 | 181 | 188 | 188 |
| Marche limitée à 500 m | 1 | 0 | 0 | 0 | 0 |
| Chefchaouen, artisanat | 1 | 0 | 0 | 0 | 0 |
| Fès, incontournable également exclu | 4 | 0 | 22 | 40 | 41 |
| **Total** | **26** | **3** | **682** | **735** | **734** |

Le gain cumulé atteint **53 minutes face à l’ordre naïf (7,2 %)** et **52 minutes face au LLM seul (7,1 %)**. Quatre scénarios concentrent le gain. Sans point de départ fourni, la première visite ne comporte aucun trajet d’approche, ce qui explique les journées à une visite et zéro minute de déplacement. La comparaison isole l’ordonnancement. La sélection libre de lieux par l’ancien agent et la qualité de ses réponses orales restent hors de cette mesure.

## Contraintes, couverture et limites

Le script relit les journées et les horaires du catalogue. Il vérifie notamment les villes, l’unicité des visites, les exclusions, l’accès sans marches si exigé, les fenêtres d’ouverture, la durée adaptée au rythme, le temps nécessaire entre deux étapes, les pauses, le budget journalier et la limite de marche. Il recalcule aussi le total des trajets. **0 scénario sur 10 présente une violation détectée**. Les deux ordres de référence peuvent également être replanifiés dans les fenêtres de ces scénarios.

Deux scénarios demandent explicitement un centre d’intérêt. L’histoire est couverte à Rabat. L’artisanat ne l’est pas à Chefchaouen, soit **1 intérêt couvert sur 2**. Le scénario strict sans marches produit zéro visite car le catalogue ne confirme l’accessibilité d’aucun candidat. L’unique incontournable explicitement demandé, Borj Nord, figure aussi dans les exclusions de ce scénario. Le planificateur applique l’exclusion et signale le conflit.

## Reproduction

Depuis `travel-avatar-backend`, avec les dépendances Python du projet :

```sh
python evaluation/planner/run_eval.py --out evaluation/planner/results/replay
```

Le départ est fixé au **mardi 22 décembre 2026**. Le calcul utilise Haversine hors ligne, les poids par défaut et la matrice interurbaine versionnée. Les distances et temps restent des estimations. Le script chronomètre sept appels à `plan()` par scénario après le chargement du catalogue. Les médianes de cette exécution vont de **0,152 à 1,180 ms** sur la machine de développement. Elles excluent les appels réseau et varient selon la machine.

La reproduction utilise les [ordres Groq enregistrés](../../travel-avatar-backend/evaluation/planner/llm_orders.json). Pour une nouvelle mesure du LLM, fournir une clé Groq et ajouter `--capture-llm --llm-orders nouveau-resultat.json`. Cette option envoie une requête groupée au modèle `openai/gpt-oss-120b`. Le script refuse une réponse qui change les arrêts ou les journées. Une nouvelle génération peut donner un autre classement.

[Scénarios d’entrée](../../travel-avatar-backend/evaluation/planner/scenarios.json) · [Résultats détaillés du 21 décembre](../../travel-avatar-backend/evaluation/planner/results/2026-12-21/scenarios.csv)
