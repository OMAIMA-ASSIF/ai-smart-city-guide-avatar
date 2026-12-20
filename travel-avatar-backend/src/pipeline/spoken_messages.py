"""Phrases parlées fixes, par langue. Usage : get_message("fr", "welcome")."""

MESSAGES: dict[str, dict[str, str]] = {
    "fr": {
        "welcome": "Bonjour ! Je suis votre guide du Maroc. Où souhaitez-vous aller ?",
        "image_received": "J'ai bien reçu votre photo, je l'analyse.",
        "landmark_recognized": "C'est {name} ! Que voulez-vous savoir ?",
        "landmark_uncertain": "Je ne suis pas sûr. Est-ce {name} ?",
        "landmark_unknown": "Je ne reconnais pas ce lieu. Essayez une autre photo.",
        "error": "Désolé, un problème est survenu. Pouvez-vous répéter ?",
        "noise": "Je n'ai pas bien entendu, pouvez-vous répéter ?",
        "tour_end": "Voilà, la visite est terminée. J'espère qu'elle vous a plu !",
    },
    "en": {
        "welcome": "Hello! I'm your Morocco guide. Where would you like to go?",
        "image_received": "I received your photo, let me analyze it.",
        "landmark_recognized": "This is {name}! What would you like to know?",
        "landmark_uncertain": "I'm not sure. Is it {name}?",
        "landmark_unknown": "I don't recognize this place. Try another photo.",
        "error": "Sorry, something went wrong. Could you repeat that?",
        "noise": "I didn't catch that, could you repeat?",
        "tour_end": "That's the end of the tour. I hope you enjoyed it!",
    },
    "ar": {
        "welcome": "مرحبًا! أنا دليلك في المغرب. إلى أين تريد الذهاب؟",
        "image_received": "وصلتني صورتك، سأقوم بتحليلها.",
        "landmark_recognized": "هذا هو {name}! ماذا تريد أن تعرف؟",
        "landmark_uncertain": "لست متأكدًا. هل هو {name}؟",
        "landmark_unknown": "لا أتعرف على هذا المكان. جرّب صورة أخرى.",
        "error": "عذرًا، حدث خطأ. هل يمكنك التكرار؟",
        "noise": "لم أسمعك جيدًا، هل يمكنك التكرار؟",
        "tour_end": "انتهت الجولة. أتمنى أن تكون قد أعجبتك!",
    },
}


def get_message(lang: str, key: str, **kwargs) -> str:
    table = MESSAGES.get(lang) or MESSAGES["fr"]
    text = table.get(key) or MESSAGES["fr"][key]
    return text.format(**kwargs) if kwargs else text