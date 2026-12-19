"""Recompose une image envoyee par morceaux (base64) par le client.

Corrige le defaut de la base : les morceaux etaient indexes par `total_chunks`, donc deux
sessions simultanees pouvaient se melanger. Ici la cle est (session_id, image_id).
"""

from __future__ import annotations

import base64
import binascii
import time
from dataclasses import dataclass, field
from typing import Callable, Optional


@dataclass
class _Pending:
    total: int
    started: float
    parts: dict[int, str] = field(default_factory=dict)
    size: int = 0


class ImageAssembler:
    def __init__(
        self,
        max_chars: int = 14_000_000,  # environ 10 Mo d'image une fois decodee
        ttl_seconds: float = 60.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_chars = max_chars
        self.ttl_seconds = ttl_seconds
        self._clock = clock
        self._pending: dict[tuple[str, str], _Pending] = {}

    def add_chunk(
        self, session_id: str, image_id: str, index: int, total: int, chunk: str
    ) -> Optional[bytes]:
        """Ajoute un morceau. Renvoie les octets de l'image quand elle est complete, sinon None.

        Leve ValueError si le message est incoherent ou si l'image depasse `max_chars`.
        """
        self._purge()
        if total < 1 or not (0 <= index < total):
            raise ValueError(f"index {index} invalide pour total={total}")

        key = (session_id, image_id)
        entry = self._pending.get(key)
        if entry is None:
            entry = _Pending(total=total, started=self._clock())
            self._pending[key] = entry
        elif entry.total != total:
            del self._pending[key]
            raise ValueError("total different entre deux morceaux de la meme image")

        previous = entry.parts.get(index)
        entry.size += len(chunk) - (len(previous) if previous else 0)
        if entry.size > self.max_chars:
            del self._pending[key]
            raise ValueError("image trop volumineuse")
        entry.parts[index] = chunk

        if len(entry.parts) < entry.total:
            return None

        del self._pending[key]
        data = "".join(entry.parts[i] for i in range(entry.total))
        if data.startswith("data:") and "," in data:  # prefixe data:image/jpeg;base64,
            data = data.split(",", 1)[1]
        try:
            return base64.b64decode(data)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("base64 invalide") from exc

    def drop_session(self, session_id: str) -> None:
        for key in [k for k in self._pending if k[0] == session_id]:
            del self._pending[key]

    def pending_count(self) -> int:
        return len(self._pending)

    def _purge(self) -> None:
        now = self._clock()
        for key in [k for k, v in self._pending.items() if now - v.started > self.ttl_seconds]:
            del self._pending[key]
