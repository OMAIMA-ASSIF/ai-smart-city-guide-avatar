"""Formes de donnees du module de reconnaissance (M1).

`Landmark` decrit un lieu reconnaissable (une entree de data/landmarks/landmarks.json).
`RecognitionResult` est ce que le reconnaisseur produit ; il sera converti vers le contrat
`LandmarkResult` de src/pipeline/messages.py.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

LandmarkType = Literal["monument", "city", "nature"]
Status = Literal["recognized", "uncertain", "unknown"]


class LocalizedName(BaseModel):
    fr: str
    en: str
    ar: str


class Landmark(BaseModel):
    id: str  # slug stable, cle de jonction avec M2 (corpus) et M3 (POI)
    name: LocalizedName
    city_id: str
    lat: float
    lng: float
    type: LandmarkType
    aliases: list[str] = Field(default_factory=list)
    text_prompts: dict[str, list[str]] = Field(default_factory=dict)  # langue -> phrases CLIP
    ref_images: list[str] = Field(default_factory=list)  # chemins relatifs a data/landmarks/
    wikidata_id: Optional[str] = None  # source des coordonnees et noms (ex. Q1137533)
    poi_id: Optional[str] = None  # lien vers M3
    corpus_id: Optional[str] = None  # lien vers M2

    def name_for(self, lang: str) -> str:
        """Nom dans la langue demandee, anglais par defaut."""
        return getattr(self.name, lang, self.name.en)


class LandmarkCandidate(BaseModel):
    id: str
    name: str
    score: float


class Thresholds(BaseModel):
    hi: float  # score minimal pour "recognized"
    lo: float  # en dessous : "unknown"
    margin: float  # ecart minimal avec le 2e lieu pour "recognized"

    @model_validator(mode="after")
    def _check(self):
        if self.lo > self.hi:
            raise ValueError("lo doit etre inferieur ou egal a hi")
        if self.margin < 0:
            raise ValueError("margin doit etre positif")
        return self


class RecognitionResult(BaseModel):
    status: Status
    landmark: Optional[Landmark] = None  # vide si uncertain ou unknown
    top_k: list[LandmarkCandidate] = Field(default_factory=list, max_length=5)
    thresholds: Thresholds
    latency_ms: int = 0
