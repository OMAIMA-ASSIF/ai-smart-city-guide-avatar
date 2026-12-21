from pydantic import BaseModel


class Document(BaseModel):
    id: str
    title: str
    lang: str
    source_url: str
    license: str
    retrieved_at: str = ""
    landmark_id: str | None = None
    city_id: str | None = None
    tags: list[str] = []
    text: str


class Chunk(BaseModel):
    doc_id: str
    text: str
    section: str = ""
    lang: str
    landmark_id: str | None = None
    city_id: str | None = None
    title: str
    source_url: str
    license: str


class RetrievedPassage(BaseModel):
    text: str
    score: float
    title: str
    source_url: str
    license: str
    lang: str
    landmark_id: str | None = None
