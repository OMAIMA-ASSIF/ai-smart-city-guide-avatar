from src.pipeline.text_cleaner import clean_for_tts


def test_keeps_24_7():
    assert "24/7" in clean_for_tts("Ouvert 24/7", "fr")


def test_keeps_price():
    assert "50 MAD" in clean_for_tts("Entrée : **50 MAD**", "fr")


def test_keeps_hours():
    assert "10h-18h" in clean_for_tts("Horaires : 10h-18h", "fr")


def test_keeps_symbols():
    out = clean_for_tts("Riad & spa, 20% de remise, +212", "fr")
    assert "&" in out and "%" in out and "+212" in out


def test_removes_markdown():
    out = clean_for_tts("# Titre\n- **gras** et [lien](http://x.y)", "fr")
    assert "#" not in out and "**" not in out and "http" not in out
    assert "gras" in out and "lien" in out