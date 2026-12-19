from __future__ import annotations

import bcrypt


def hash_password(password: str) -> str:
    """Hache un mot de passe avec bcrypt (sel aleatoire inclus)."""
    raw = password.encode("utf-8")
    if len(raw) > 72:
        raise ValueError("Le mot de passe depasse 72 octets (limite bcrypt)")
    return bcrypt.hashpw(raw, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False
