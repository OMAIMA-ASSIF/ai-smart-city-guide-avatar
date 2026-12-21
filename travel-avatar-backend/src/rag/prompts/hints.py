"""Ligne ajoutée à la question selon le statut de reconnaissance de la photo."""

HINTS = {
    "fr": {
        "recognized": "[Lieu reconnu : {names}]",
        "uncertain": "[Lieu incertain, candidats possibles : {names}. Ne pas affirmer.]",
        "unknown": "[Lieu non reconnu. Demander une autre photo.]",
    },
    "en": {
        "recognized": "[Recognized place: {names}]",
        "uncertain": "[Uncertain place, possible candidates: {names}. Do not assert.]",
        "unknown": "[Place not recognized. Ask for another photo.]",
    },
    "ar": {
        "recognized": "[المكان المعروف: {names}]",
        "uncertain": "[المكان غير مؤكد، الاحتمالات: {names}. لا تجزم.]",
        "unknown": "[لم يتم التعرف على المكان. اطلب صورة أخرى.]",
    },
}


def format_landmark_hint(session, lang: str) -> str:
    lm = getattr(session, "landmark", None)
    if lm is None:
        return ""
    table = HINTS.get(lang, HINTS["fr"])
    if lm.status == "recognized":
        return table["recognized"].format(names=lm.landmark.name)
    if lm.status == "uncertain":
        return table["uncertain"].format(names=", ".join(c.name for c in lm.top_k[:3]))
    return table["unknown"]
