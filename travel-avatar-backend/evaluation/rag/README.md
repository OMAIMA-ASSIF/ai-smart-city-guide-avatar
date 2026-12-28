# Évaluation RAG (Membre 2)

Les commandes se lancent depuis `travel-avatar-backend/` avec un environnement qui contient
`sentence-transformers`, `qdrant-client`, `groq`, `python-dotenv` (par exemple `.venv-m2`).
Les clés `GROQ_API_KEY` et `SERPER_API_KEY` sont lues dans `.env` (non versionné).
Les résultats détaillés et les limites sont dans [docs/evaluation/rag.md](../../../docs/evaluation/rag.md).

## 1. Construire l'index local

```powershell
.\.venv-m2\Scripts\python.exe scripts/ingest_corpus.py --rebuild --qdrant data/qdrant_local
```

Le corpus courant contient 110 documents (fr, en, ar) découpés en 2635 passages.
Le dernier affichage peut signaler une erreur `msvcrt` dans le destructeur de `QdrantClient`
sous Windows après l'écriture : l'index est bien produit (le message vient de `portalocker` à la fermeture).

## 2. Calibrer le seuil de refus

```powershell
.\.venv-m2\Scripts\python.exe evaluation/rag/calibrate.py --qdrant data/qdrant_local
```

Le script affiche le score du meilleur passage pour chacune des 50 questions de
`data/corpus/qa_gold.jsonl`. Le seuil retenu est `0.869` (`THRESHOLD` dans `evaluation/rag/run_eval.py`) :
il laisse passer 2 questions sans réponse sur 10 et conserve 38 questions avec réponse sur 40.

## 3. Évaluer le mode rag

```powershell
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --modes rag --pause 0 --qdrant data/qdrant_local --out evaluation/rag/results/final
```

- `rag` : recherche dans l'index (`k=4`), seuil appliqué au meilleur passage, sources citées.
- `llm_only` : modèle seul, sans passage.
- `web` : 4 résultats Serper transmis au modèle.
- Le dossier `--out` est repris automatiquement : une relance après une coupure de quota
  ne refait pas les lignes déjà présentes dans `answers.jsonl`.
- Sans `--qdrant`, le script utilise `QDRANT_URL` du `.env` puis `data/qdrant_local`.
- `--model` choisit le modèle Groq (réponse et juge) ; défaut `openai/gpt-oss-120b`.
  Chaque ligne de `answers.jsonl` enregistre le modèle utilisé.
- `--ids q001,qt05` limite le run à un sous-ensemble de questions ; `--report-only`
  régénère `summary.md` depuis `answers.jsonl` sans appel API.

### Run final sur 50 questions et quota Groq

Le plan gratuit Groq limite chaque modèle à `100` requêtes par jour, soit exactement
`2 × 50` requêtes pour un mode complet (réponse + juge). Le 28 décembre 2026, le quota
de `openai/gpt-oss-120b` s'est épuisé après q025 ; les questions q026 à q050 (anglais,
arabe et pièges) ont été évaluées avec `openai/gpt-oss-20b` (quota distinct, même
protocole) dans le même dossier :

```powershell
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --modes rag --model openai/gpt-oss-20b --pause 0 --qdrant data/qdrant_local --out evaluation/rag/results/final
```

Pour rejouer exactement la répartition enregistrée depuis un dossier vide : premier appel
avec `--ids` sur q001 à q025 et le modèle 120b, second appel avec `--ids` sur q026 à q040
puis qt01 à qt10 et le modèle 20b. Le dossier `results/final/` versionné permet aussi de
régénérer `summary.md` directement avec `--report-only`.

### Comparatif llm_only / web sur un sous-ensemble

Pour la même raison de quota, `llm_only` et `web` n'ont pas pu être lancés sur 50 questions.
Le dossier `results/comparatif-10/` compare les trois modes sur 9 questions (q026, q028,
q031, q033, q036, q037, q038, qt01, qt05), toutes situées dans la partie q026–q050, donc
évaluées avec `openai/gpt-oss-20b`. La 10e question prévue (qt06) est mesurée en `rag`
dans le run final, mais ses lignes `llm_only` et `web` n'ont pas pu être lancées (quota
atteint, 18/20 lignes) : elle est exclue du tableau pour garder le même ensemble. La
commande ci-dessous reprend là où elle s'est arrêtée et complète qt06 quand le quota le
permet ; l'extraction réintègre alors sa ligne `rag` :

```powershell
# 1. llm_only et web sur 10 questions (40 requêtes, modèle 20b)
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --modes llm_only web --model openai/gpt-oss-20b --pause 0 `
    --ids q026,q028,q031,q033,q036,q037,q038,qt01,qt05,qt06 --out evaluation/rag/results/comparatif-10

# 2. lignes rag des mêmes questions, extraites du run final (même modèle et même protocole)
.\.venv-m2\Scripts\python.exe -c "import json,pathlib; ids={'q026','q028','q031','q033','q036','q037','q038','qt01','qt05','qt06'}; src=pathlib.Path('evaluation/rag/results/final/answers.jsonl'); dst=pathlib.Path('evaluation/rag/results/comparatif-10/answers.jsonl'); rows=[json.loads(l) for l in dst.read_text(encoding='utf-8').splitlines() if l.strip()]; done={r['id'] for r in rows if r['mode']=='rag'}; rows += [r for r in (json.loads(l) for l in src.read_text(encoding='utf-8').splitlines() if l.strip()) if r['mode']=='rag' and r['id'] in ids and r['id'] not in done]; dst.write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows), encoding='utf-8')"

# 3. tableau comparatif
.\.venv-m2\Scripts\python.exe evaluation/rag/run_eval.py --report-only --out evaluation/rag/results/comparatif-10
```
