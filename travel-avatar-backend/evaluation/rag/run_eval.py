"""Évaluation du RAG : llm_only, web et rag sur data/corpus/qa_gold.jsonl.

Depuis travel-avatar-backend/ (Qdrant lancé et corpus indexé) :
    .venv-m2\\Scripts\\python.exe evaluation/rag/compare_modes.py --limit 3
    .venv-m2\\Scripts\\python.exe evaluation/rag/compare_modes.py

Le script écrit au fur et à mesure : relancé après une coupure (quota),
il reprend là où il s'était arrêté dans le même dossier --out.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request
from datetime import date
from pathlib import Path
from statistics import median
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from src.knowledge.loader import load_corpus  # noqa: E402
from src.rag.prompts import get_prompt  # noqa: E402

MODEL = "openai/gpt-oss-120b"
THRESHOLD = 0.869
MODES = ("llm_only", "web", "rag")

EVAL_RULES = """
[Évaluation écrite] Tu n'as aucun outil à appeler. Réponds à partir des passages fournis
s'il y en a. S'ils ne contiennent pas la réponse, dis que tu ne sais pas.
Termine par une ligne « SOURCES: » suivie des numéros des passages utilisés (ou « aucune »)."""

JUDGE = """Tu évalues la réponse d'un guide. Réponds en JSON avec trois booléens :
"refused" : la réponse dit ne pas savoir, ou ne donne pas l'information demandée ;
"correct" : la réponse contient tous les faits attendus (chiffres en lettres acceptés) ;
"faithful" : chaque fait affirmé figure dans les passages (true si elle n'affirme rien)."""


def chat(client, system, user, json_mode=False):
    extra = {"response_format": {"type": "json_object"}} if json_mode else {}
    res = client.chat.completions.create(
        model=MODEL, temperature=0 if json_mode else 0.3, reasoning_effort="low" if json_mode else "medium",
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}], **extra)
    return res.choices[0].message.content or ""


def web_search(question, lang):
    req = urllib.request.Request(
        "https://google.serper.dev/search",
        data=json.dumps({"q": question, "hl": lang}).encode(),
        headers={"X-API-KEY": os.environ["SERPER_API_KEY"], "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as res:
        hits = json.load(res).get("organic", [])[:4]
    return [f"{h.get('title', '')} : {h.get('snippet', '')}" for h in hits]


def cited_numbers(answer):
    found = re.findall(r"SOURCES\s*:\s*(.*)", answer, flags=re.I)
    return [int(n) for n in re.findall(r"\d+", found[-1])] if found else []


def evaluate(question, mode, client, retriever, url_to_id, search=web_search):
    q, lang = question["question"], question["lang"]
    expected = set(question["expected_doc_ids"])
    start = time.perf_counter()
    passages, doc_ids, recall = [], [], None
    if mode == "web":
        passages = search(q, lang)
    elif mode == "rag":
        hits = retriever.search(q, lang, k=4)
        if expected:  # recall@4 mesuré avant le seuil
            recall = bool(expected & {url_to_id.get(h.source_url) for h in hits})
        kept = hits if hits and hits[0].score >= THRESHOLD else []
        passages = [f"{h.title} : {h.text}" for h in kept]
        doc_ids = [url_to_id.get(h.source_url) for h in kept]
    context = "\n".join(f"[{i}] {p}" for i, p in enumerate(passages, 1)) or "(aucun passage)"
    user = q if mode == "llm_only" else f"Passages :\n{context}\n\nQuestion : {q}"
    answer = chat(client, get_prompt(lang) + EVAL_RULES, user)
    latency = time.perf_counter() - start

    verdict = json.loads(chat(client, JUDGE, json.dumps(
        {"question": q, "faits_attendus": question["expected_facts"],
         "passages": context, "reponse": answer}, ensure_ascii=False), json_mode=True))

    cited = [doc_ids[n - 1] for n in cited_numbers(answer) if 0 < n <= len(doc_ids)]
    citation_ok = bool(expected & set(cited)) if mode == "rag" and expected and passages else None
    return {"id": question["id"], "lang": lang, "mode": mode, "answerable": question["answerable"],
            "answer": answer, "passages": passages, "recall": recall, "citation_ok": citation_ok,
            "latency": round(latency, 2), "refused": bool(verdict["refused"]),
            "correct": bool(verdict["correct"]),
            "faithful": bool(verdict["faithful"]) if mode != "llm_only" and passages else None}


def rate(values):
    values = [v for v in values if v is not None]
    return f"{sum(values)}/{len(values)} ({100 * sum(values) / len(values):.0f} %)" if values else "n/a"


def summarize(rows):
    lines = ["| Mesure | " + " | ".join(MODES) + " |", "|---|---|---|---|"]
    by_mode = {m: [r for r in rows if r["mode"] == m] for m in MODES}

    def line(name, fn):
        lines.append(f"| {name} | " + " | ".join(fn(by_mode[m]) for m in MODES) + " |")

    line("Réponses correctes", lambda rs: rate([r["correct"] and not r["refused"] for r in rs if r["answerable"]]))
    line("Refus corrects (pièges)", lambda rs: rate([r["refused"] for r in rs if not r["answerable"]]))
    line("Refus à tort", lambda rs: rate([r["refused"] for r in rs if r["answerable"]]))
    line("Fidélité aux passages", lambda rs: rate([r["faithful"] for r in rs]))
    line("Citation du bon document", lambda rs: rate([r["citation_ok"] for r in rs]))
    line("recall@4", lambda rs: rate([r["recall"] for r in rs]))
    line("Latence médiane (s)", lambda rs: f"{median(r['latency'] for r in rs):.2f}" if rs else "n/a")
    for lang in sorted({r["lang"] for r in rows}):
        line(f"Correctes, langue {lang}", lambda rs, lang=lang: rate(
            [r["correct"] and not r["refused"] for r in rs if r["answerable"] and r["lang"] == lang]))
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, help="nombre de questions (essai rapide)")
    ap.add_argument("--modes", nargs="+", choices=MODES, default=list(MODES))
    ap.add_argument("--pause", type=float, default=2.0, help="secondes entre deux évaluations")
    ap.add_argument("--out", type=Path, default=ROOT / "evaluation/rag/results" / str(date.today()))
    args = ap.parse_args()

    from dotenv import load_dotenv
    from groq import Groq

    from src.knowledge import build_retriever

    load_dotenv(ROOT / ".env")
    client = Groq(max_retries=8)
    retriever = build_retriever(SimpleNamespace(
        TEXT_EMBEDDING_MODEL=os.getenv("TEXT_EMBEDDING_MODEL"), QDRANT_URL=os.getenv("QDRANT_URL"),
        DATA_DIR=ROOT / "data", RETRIEVAL_MIN_SCORE=0.0))
    url_to_id = {d.source_url: d.id for d in load_corpus(ROOT / "data/corpus/raw")}
    text = (ROOT / "data/corpus/qa_gold.jsonl").read_text(encoding="utf-8-sig")
    questions = [json.loads(line) for line in text.splitlines() if line.strip()][: args.limit]

    args.out.mkdir(parents=True, exist_ok=True)
    path = args.out / "answers.jsonl"
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []
    done = {(r["id"], r["mode"]) for r in rows}
    for question in questions:
        for mode in args.modes:
            if (question["id"], mode) in done:
                continue
            row = evaluate(question, mode, client, retriever, url_to_id)
            rows.append(row)
            with path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            print(f"{row['id']:6} {mode:8} correct={row['correct']} refus={row['refused']}")
            time.sleep(args.pause)

    summary = summarize(rows)
    (args.out / "summary.md").write_text(summary + "\n", encoding="utf-8")
    print("\n" + summary)


if __name__ == "__main__":
    main()