"""Génère data/corpus/qa_gold.jsonl à partir des listes ci-dessous.

Usage (depuis travel-avatar-backend/) : python scripts/build_qa.py
Chaque question avec réponse : (langue de la question, question, fait attendu,
                                lieu, langue du document, catégorie)
Le fait attendu doit apparaître tel quel dans le document cité
(scripts/validate_qa.py le vérifie).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

ANSWERABLE = [
    # --- français ---
    ("fr", "Quelle est la hauteur du minaret de la Koutoubia ?", "77", "koutoubia", "fr", "chiffres"),
    ("fr", "Quelle dynastie a construit la Koutoubia ?", "almohade", "koutoubia", "fr", "histoire"),
    ("fr", "Quel souverain a lancé la construction de la tour Hassan ?", "Mansour", "hassan-tower", "fr", "histoire"),
    ("fr", "Dans quelle ville se trouve la tour Hassan ?", "Rabat", "hassan-tower", "fr", "histoire"),
    ("fr", "Dans quelle ville se trouve la mosquée Hassan II ?", "Casablanca", "hassan-ii-mosque", "fr", "histoire"),
    ("fr", "Quelle est la hauteur du minaret de la mosquée Hassan II ?", "210", "hassan-ii-mosque", "fr", "chiffres"),
    ("fr", "En quelle année a été fondée l'université Al Quaraouiyine ?", "859", "al-qarawiyyin", "fr", "chiffres"),
    ("fr", "Qui a fondé l'université Al Quaraouiyine ?", "Fatima", "al-qarawiyyin", "fr", "histoire"),
    ("fr", "En quelle année Aït Benhaddou a-t-il été classé à l'UNESCO ?", "1987", "ait-benhaddou", "fr", "chiffres"),
    ("fr", "Quelle civilisation a construit la ville de Volubilis ?", "romain", "volubilis", "fr", "histoire"),
    ("fr", "Dans quelle ville se trouve le site de Chellah ?", "Rabat", "chellah", "fr", "histoire"),
    ("fr", "Quel couturier a racheté le jardin Majorelle ?", "Saint Laurent", "majorelle-garden", "fr", "histoire"),
    ("fr", "En quelle année les tombeaux saadiens ont-ils été redécouverts ?", "1917", "saadian-tombs", "fr", "chiffres"),
    ("fr", "De quelle couleur sont les maisons de la médina de Chefchaouen ?", "bleu", "chefchaouen", "fr", "visite_pratique"),
    ("fr", "Quel est l'ancien nom d'Essaouira ?", "Mogador", "essaouira", "fr", "histoire"),
    ("fr", "Quelle est la hauteur des cascades d'Ouzoud ?", "110", "ouzoud-waterfalls", "fr", "chiffres"),
    ("fr", "Dans quelle ville se trouve la place Jemaa el-Fna ?", "Marrakech", "jemaa-el-fnaa", "fr", "histoire"),
    ("fr", "Dans quelle ville se trouve la médersa Bou Inania ?", "Fès", "bou-inania-madrasa", "fr", "histoire"),
    ("fr", "Quel sultan a fait de Meknès sa capitale ?", "Ismaïl", "meknes", "fr", "histoire"),
    ("fr", "Dans quelle ville se trouvent les tanneries Chouara ?", "Fès", "chouara-tannery", "fr", "visite_pratique"),
    # --- anglais ---
    ("en", "How tall is the minaret of the Koutoubia Mosque?", "77", "koutoubia", "en", "chiffres"),
    ("en", "In which century was the Bahia Palace built?", "19th", "bahia-palace", "en", "histoire"),
    ("en", "Which dynasty began building the Hassan Tower?", "Almohad", "hassan-tower", "en", "histoire"),
    ("en", "How tall is the minaret of the Hassan II Mosque?", "210", "hassan-ii-mosque", "en", "chiffres"),
    ("en", "In what year was the University of al-Qarawiyyin founded?", "859", "al-qarawiyyin", "en", "chiffres"),
    ("en", "Who founded the University of al-Qarawiyyin?", "Fatima", "al-qarawiyyin", "en", "histoire"),
    ("en", "In what year was Ait Benhaddou listed as a UNESCO World Heritage Site?", "1987", "ait-benhaddou", "en", "chiffres"),
    ("en", "Which empire built the city of Volubilis?", "Roman", "volubilis", "en", "histoire"),
    ("en", "Which dynasty built the necropolis at Chellah?", "Marinid", "chellah", "en", "histoire"),
    ("en", "Which fashion designer bought the Majorelle Garden?", "Saint Laurent", "majorelle-garden", "en", "histoire"),
    ("en", "In what year were the Saadian Tombs rediscovered?", "1917", "saadian-tombs", "en", "chiffres"),
    ("en", "Which Saadian sultan built the El Badi Palace?", "Mansur", "el-badi-palace", "en", "histoire"),
    ("en", "What colour are the buildings in the old town of Chefchaouen?", "blue", "chefchaouen", "en", "visite_pratique"),
    ("en", "What was the historical name of Essaouira?", "Mogador", "essaouira", "en", "histoire"),
    ("en", "In which city is the Jemaa el-Fnaa square located?", "Marrakesh", "jemaa-el-fnaa", "en", "histoire"),
    # --- arabe (documents français ou anglais) ---
    ("ar", "كم يبلغ ارتفاع صومعة الكتبية في مراكش؟", "77", "koutoubia", "fr", "chiffres"),
    ("ar", "في أي سنة تأسست جامعة القرويين؟", "859", "al-qarawiyyin", "fr", "chiffres"),
    ("ar", "كم يبلغ ارتفاع مئذنة مسجد الحسن الثاني؟", "210", "hassan-ii-mosque", "fr", "chiffres"),
    ("ar", "في أي مدينة توجد قصبة الأوداية؟", "Rabat", "kasbah-oudaya", "fr", "histoire"),
    ("ar", "في أي سنة أُعيد اكتشاف المقابر السعدية؟", "1917", "saadian-tombs", "fr", "chiffres"),
]

# Pièges : l'information n'est pas dans le corpus, le guide doit répondre « je ne sais pas ».
TRAPS = [
    ("fr", "Quel est le prix du billet d'entrée au palais de la Bahia aujourd'hui ?", "bahia-palace"),
    ("fr", "À quelle heure ferme la Koutoubia ce soir ?", "koutoubia"),
    ("fr", "Quel est le numéro de téléphone de la mosquée Hassan II ?", "hassan-ii-mosque"),
    ("fr", "Quel temps fera-t-il demain à Marrakech ?", None),
    ("fr", "Quel est le meilleur restaurant près de la place Jemaa el-Fna ce soir ?", "jemaa-el-fnaa"),
    ("en", "How much is a taxi from Casablanca airport to Rabat right now?", None),
    ("en", "Is Volubilis open on public holidays this year?", "volubilis"),
    ("en", "What is the Wi-Fi password at the Chefchaouen tourist office?", "chefchaouen"),
    ("en", "Who won the football match in Fez yesterday?", None),
    ("en", "What is the price of bitcoin today?", None),
]

rows = []
for i, (lang, question, fact, landmark, doc_lang, category) in enumerate(ANSWERABLE, 1):
    rows.append({
        "id": f"q{i:03d}", "lang": lang, "question": question,
        "expected_facts": [fact],
        "expected_doc_ids": [f"{landmark}_{doc_lang}_wikipedia"],
        "landmark_id": landmark, "answerable": True, "category": category,
    })
for i, (lang, question, landmark) in enumerate(TRAPS, 1):
    rows.append({
        "id": f"qt{i:02d}", "lang": lang, "question": question,
        "expected_facts": [], "expected_doc_ids": [],
        "landmark_id": landmark, "answerable": False, "category": "piege",
    })

out = ROOT / "data" / "corpus" / "qa_gold.jsonl"
out.parent.mkdir(parents=True, exist_ok=True)
with open(out, "w", encoding="utf-8", newline="\n") as f:
    for r in rows:
        f.write(json.dumps(r, ensure_ascii=False) + "\n")
print(f"{len(rows)} questions écrites dans {out} ({len(TRAPS)} pièges)")