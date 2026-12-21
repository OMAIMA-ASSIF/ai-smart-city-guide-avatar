import re

from .schemas import Chunk, Document


def split(doc: Document, max_chars: int = 800, overlap: int = 100) -> list[Chunk]:
    """Découpe par sections '## Titre', puis par blocs de max_chars avec chevauchement."""
    parts = re.split(r"^##\s+(.+)$", doc.text, flags=re.M)
    pairs = [("", parts[0])] + list(zip(parts[1::2], parts[2::2]))
    chunks = []
    for section, body in pairs:
        body = body.strip()
        start = 0
        while start < len(body):
            piece = body[start:start + max_chars].strip()
            if piece:
                chunks.append(Chunk(
                    doc_id=doc.id, text=piece, section=section.strip(), lang=doc.lang,
                    landmark_id=doc.landmark_id, city_id=doc.city_id,
                    title=doc.title, source_url=doc.source_url, license=doc.license,
                ))
            if start + max_chars >= len(body):
                break
            start += max_chars - overlap
    return chunks
