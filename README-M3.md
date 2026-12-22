# Membre 3 — Livrer le moteur d’itinéraire

Le rôle de M3 est de transformer les préférences du visiteur en visites ordonnées et réalisables, puis de transmettre **le même parcours** à l’agent, à la carte et au narrateur. Le développement principal et l’évaluation sont terminés localement. **Il reste à compléter les traductions, publier les branches, faire relire les changements et valider la démo intégrée.**

Ce guide se lit depuis la racine du dépôt. Les commandes sont prévues pour PowerShell. Toutes les commandes Git sont regroupées dans la dernière section.

## 1. Ce que tu as déjà réalisé

| Branche locale | Livrable à remettre |
|---|---|
| `feat/m3-models-fixtures` | Contrats Python et TypeScript, exemple d’itinéraire et correspondance entre POI, étape active et monument reconnu. |
| `feat/m3-data` | Catalogue de 60 lieux dans 6 villes, identifiants M1/M2, chargeur et validateur. |
| `feat/m3-distance` | Matrices de distances et de durées, routage OSRM avec cache et repli Haversine. |
| `feat/m3-scoring-solver` | Sélection selon les intérêts et l’accessibilité, ordre des visites, horaires, pauses et budget quotidien. |
| `feat/m3-service-api` | `build_planner(config)`, service multi-jours et multi-villes, routes `POST /api/itinerary`, `GET /api/pois` et `GET /api/route`. |
| `feat/m3-agent-tool` | Outils `plan_itinerary` et `find_places`, mémorisation dans la session et événement `itinerary_data`. |
| `feat/m3-narrator` | Commentaires par étape, événements `step_focus` et `step_done`, commandes suivant, précédent, répéter et aller à une étape. |
| `feat/m3-eval` | Dix scénarios reproductibles et comparaison des temps de trajet à étapes identiques. |
| `docs/m3-final` | Fiche de contribution et références aux preuves. C’est la branche locale qui réunit tous les changements précédents. |

[Contrats partagés](docs/CONTRACTS.md) · [Catalogue](travel-avatar-backend/data/planner/README.md) · [Résultats mesurés](docs/evaluation/planner.md) · [Fiche de contribution](docs/CONTRIBUTIONS.md)

## 2. Ce qu’il te reste à faire personnellement

- [ ] **Traductions M3.** Dans `travel-avatar-frontend/src/i18n/locales/`, créer `fr.itinerary.json`, `en.itinerary.json` et `ar.itinerary.json`. Employer les mêmes clés pour les intérêts, le rythme, les options d’accessibilité et les avertissements. Vérifier leur chargement dans [la configuration i18n](travel-avatar-frontend/src/i18n/i18n.ts) et faire relire les libellés arabes. Le changement de langue doit modifier le texte affiché tout en conservant les valeurs techniques envoyées au backend.
- [ ] **Remise à l’équipe.** Publier les branches et transmettre à M2, M4 et M5 les interfaces indiquées ci-dessous. Les fixtures et le code déjà prêts peuvent être partagés avant la fin des traductions.
- [ ] **Relectures.** Relire deux PR d’autres membres. Ajouter leurs liens à [ta fiche](docs/CONTRIBUTIONS.md) après relecture effective.
- [ ] **Démo.** Réaliser avec M4 et M5 le parcours de la section 4. Reporter le résultat observé et les éventuelles limites dans la fiche.

## 3. Qui a besoin de quoi ?

| Membre | Ce que M3 lui fournit | Ce qui reste de son côté ou en commun |
|---|---|---|
| M1 — vision | Correspondances `poi.id` ↔ `landmark_id`, avec les mêmes `city_id`. | Confirmer les nouveaux identifiants si le catalogue évolue. Le registre actuel permet déjà de livrer M3. |
| M2 — agent et sources | [Outils d’itinéraire](travel-avatar-backend/src/rag/tools_itinerary.py), ordre des étapes et [correspondances avec le corpus](travel-avatar-backend/data/planner/pois.json). | Coordonner les modifications communes de `graph.py` avec `feat/m2-toolprompts`. Confirmer l’injection du retriever avec M5. La narration actuelle recherche par `landmark_id` et `city_id`. |
| M4 — carte | [Exemple de parcours](docs/fixtures/itinerary.sample.json), [exemple d’étape active](docs/fixtures/step_focus.sample.json), GeoJSON, état `activeStep` et action `sendStepControl`. | Relier l’écran de carte et les boutons à ces données. M4 peut commencer avec les fixtures. |
| M5 — plateforme | [Fabrique du planificateur](travel-avatar-backend/src/planner/__init__.py), [API](travel-avatar-backend/src/api/itinerary.py) et [narrateur](travel-avatar-backend/src/pipeline/itinerary_narrator.py). | Corriger le démarrage complet du backend, notamment l’import Simli et les fins de ligne du script Linux sur Windows. Déployer la version intégrée avec M3 en mode réel. |

## 4. Vérifier avant de déclarer la livraison complète

**Dernier audit sur la version locale finale.** Les 46 tests M3 passent. Sur le backend complet, 186 tests passent et 5 tests lents de vision échouent dans l’environnement local faute d’OpenCLIP. L’export web Expo réussit. Le contrôle TypeScript global signale six erreurs dans la carte, l’avatar et les icônes. La démo réelle carte–voix reste à confirmer.

**Rejouer les vérifications M3.** Depuis la racine, avec l’environnement Python du backend activé et ses dépendances installées :

```powershell
Push-Location travel-avatar-backend
$env:PYTHON_DOTENV_DISABLED = '1'
python scripts/validate_pois.py
python -m pytest -q tests/planner
python -m pytest -q -m "not slow"
python evaluation/planner/run_eval.py --out "$env:TEMP/m3-eval-verification"
Remove-Item Env:PYTHON_DOTENV_DISABLED
Pop-Location
```

La variable isole les tests du mode démo défini dans le fichier local `.env`.
L’évaluation réutilise les ordres LLM enregistrés et fonctionne hors ligne.

Sur les dix scénarios évalués, le moteur M3 programme **43 visites sur 13 des
14 journées**, sans violation détectée des contraintes dures. Le temps de
trajet cumulé est estimé à **783 minutes**, contre **937 minutes** pour
l’ordre alphabétique et **925 minutes** pour l’ordre proposé par le LLM,
à lieux identiques pour chaque journée.

Le gain atteint **16,44 %** face à l’ordre alphabétique et **15,35 %**
face au LLM. Les deux méthodes de référence dépassent le budget de temps
journalier dans deux scénarios.

Le catalogue contient **60 points d’intérêt répartis dans 6 villes**,
dont 27 disposent d’horaires renseignés et 30 de tarifs documentés.
L’accès sans marches est confirmé pour un lieu. Les informations
d’accessibilité inconnues restent exclues en mode strict.

Les résultats détaillés et la procédure de reproduction sont disponibles
dans [l’évaluation du planificateur](docs/evaluation/planner.md).

**Test de réception avec M4 et M5.** Sur une version intégrée qui démarre, retirer uniquement `itinerary` de la liste locale `MOCK_MODULES`, puis recréer le backend avec cette configuration. Le fichier `.env` reste privé. Dans PowerShell :

```powershell
$body = @{city_ids = @('rabat'); days = 1; hours_per_day = 6; language = 'fr'} | ConvertTo-Json
$trip = Invoke-RestMethod -Method Post -Uri 'http://localhost:3001/api/itinerary?start_date=2026-12-22' -ContentType 'application/json' -Body $body
$trip.days | Select-Object day, city_id
$trip.days[0].steps | ForEach-Object { $_.poi.name }
```

La réponse attendue contient Rabat, Chellah et le zoo de Rabat. Si Marrakech apparaît, vérifier la version déployée et le mode simulé. Ensuite, **demander Rabat à l’avatar dans une session WebRTC** pour créer le parcours de cette session. Dire « commencer la visite », puis « suivant » et « répéter ». Vérifier que la carte cible le bon lieu avant la voix, que l’index reste identique lors d’une répétition et qu’une interruption suspend la progression.

## 5. Commandes Git — à exécuter en dernier, pour livrer

**A. Enregistrer le dernier travail local.** Ces commandes supposent que les huit branches de développement et leurs commits existent déjà, comme lors de l’audit. Depuis la racine du dépôt, vérifier la branche et la liste des changements. Si des fichiers personnels ou un `.env` apparaissent, les laisser hors des commits.

```powershell
git status --short --branch
git branch --show-current
git log --oneline --reverse develop..docs/m3-final
```

Sur `docs/m3-final`, après avoir effectivement créé et vérifié les traductions, enregistrer seulement les fichiers concernés. Ajouter `i18n.ts` s’il a été modifié pour charger les ressources.

```powershell
git switch docs/m3-final
git add -- travel-avatar-frontend/src/i18n/locales/fr.itinerary.json travel-avatar-frontend/src/i18n/locales/en.itinerary.json travel-avatar-frontend/src/i18n/locales/ar.itinerary.json travel-avatar-frontend/src/i18n/i18n.ts
git diff --cached --check
git diff --cached --stat
git commit -m "feat(planner): ajouter les traductions d'itineraire fr en ar"
```

Enregistrer ce guide. Ajouter la fiche de contribution au même commit seulement si elle a été mise à jour avec des preuves réelles.

```powershell
git add -- README-M3.md docs/CONTRIBUTIONS.md
git diff --cached --check
git diff --cached --stat
git commit -m "docs(planner): documenter la livraison M3"
git status --short --branch
```

**B. Publier les neuf branches.** Le bloc PowerShell s’arrête si un push échoue. En cas de rejet parce qu’une branche distante a avancé, examiner la divergence avec son auteur avant de reprendre. Ces commandes ne forcent aucun push.

```powershell
git fetch origin
$branchesM3 = @(
    'feat/m3-models-fixtures',
    'feat/m3-data',
    'feat/m3-distance',
    'feat/m3-scoring-solver',
    'feat/m3-service-api',
    'feat/m3-agent-tool',
    'feat/m3-narrator',
    'feat/m3-eval',
    'docs/m3-final'
)
foreach ($branche in $branchesM3) {
    git push --set-upstream origin $branche
    if ($LASTEXITCODE -ne 0) { throw "Publication interrompue sur $branche" }
}
git ls-remote --heads origin 'feat/m3-*' 'docs/m3-final'
```

**C. Ouvrir les PR dans GitHub.** Dans **Pull requests → New pull request**, choisir `develop` comme base et `feat/m3-models-fixtures` comme première branche à comparer. Demander une relecture à M4. Après sa fusion, répéter dans l’ordre du bloc précédent. Les branches sont empilées : avec **Create a merge commit**, les commits précédents restent reconnus comme déjà intégrés. Si l’équipe impose le squash ou le rebase, convenir avec M5 du réalignement des branches suivantes avant de poursuivre. Pour la PR de l’outil agent, coordonner la relecture de `graph.py` avec M2. Publier les branches suffit déjà à donner accès au code aux autres membres.

**D. Confirmer la livraison après la dernière fusion.** Avec la stratégie par commits de fusion décrite ci-dessus, la dernière commande PowerShell confirme que le commit final M3 est inclus dans le `develop` distant.

```powershell
git fetch origin
git log -1 --oneline origin/develop
git merge-base --is-ancestor docs/m3-final origin/develop
if ($LASTEXITCODE -eq 0) { 'Livraison M3 confirmee sur origin/develop' } else { 'Integration M3 a verifier' }
```
