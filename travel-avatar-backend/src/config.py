from dotenv import load_dotenv
import os
from pathlib import Path
from loguru import logger

load_dotenv()


def _bool_env(key: str, default: bool = True) -> bool:
    raw = os.getenv(key)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


class Config:
    def __init__(self):
        # Required service configurations
        self.AVATAR_VIDEO_ENABLED = _bool_env("AVATAR_VIDEO_ENABLED", True)
        self._setup_groq()
        self._setup_tavus()
        self._setup_serper()
        self._setup_cartesia()
        self._setup_google_maps()

        # Optional LangSmith configuration
        self._setup_langsmith()
        self._setup_qdrant()
        self._setup_app_settings()

    def _get_required_env(self, key: str) -> str:
        """Get required environment variable or raise error if not found."""
        value = os.getenv(key)
        if not value:
            raise ValueError(f"{key} environment variable is not set.")
        return value

    def _setup_tavus(self) -> None:
        """Setup Tavus configuration (required only when AVATAR_VIDEO_ENABLED is true)."""
        if self.AVATAR_VIDEO_ENABLED:
            self.TAVUS_API_KEY = self._get_required_env("TAVUS_API_KEY")
        else:
            self.TAVUS_API_KEY = os.getenv("TAVUS_API_KEY", "")
            logger.info("AVATAR_VIDEO_ENABLED=false : Tavus video disabled (audio-only WebRTC)")

    def _setup_serper(self) -> None:
        """Setup Serper configuration."""
        self.SERPER_API_KEY = self._get_required_env("SERPER_API_KEY")

    def _setup_cartesia(self) -> None:
        """Setup Cartesia configuration."""
        self.CARTESIA_API_KEY = self._get_required_env("CARTESIA_API_KEY")

    def _setup_google_maps(self) -> None:
        """Setup Google Maps configuration."""
        self.GOOGLE_MAPS_API_KEY = self._get_required_env(
            "GOOGLE_MAPS_API_KEY"
        )

    def _setup_groq(self) -> None:
        """Setup heygen configuration."""
        self.GROQ_API_KEY = self._get_required_env("GROQ_API_KEY")

    def _setup_langsmith(self) -> None:
        """Setup LangSmith configuration if API key is available."""
        try:
            langsmith_key = os.getenv("LANGSMITH_API_KEY")
            if langsmith_key:
                self.LANGSMITH_API_KEY = langsmith_key
                self.LANGSMITH_PROJECT = os.getenv(
                    "LANGSMITH_PROJECT", "morocco-travel-assistant"
                )
                os.environ.update(
                    {
                        "LANGSMITH_PROJECT": self.LANGSMITH_PROJECT,
                        "LANGSMITH_API_KEY": self.LANGSMITH_API_KEY,
                        "LANGSMITH_TRACING": "true",
                    }
                )
            else:
                self.LANGSMITH_API_KEY = None
                self.LANGSMITH_PROJECT = None
        except Exception:
            self.LANGSMITH_API_KEY = None
            self.LANGSMITH_PROJECT = None
        if not self.LANGSMITH_API_KEY:
            logger.warning(
                "LangSmith API Key not found. LangSmith tracing will not be enabled."
            )

    def _setup_qdrant(self) -> None:
        """Setup qdrant configuration if API key is available, else default to memory."""
        try:
            QDRANT_URL = os.getenv("QDRANT_URL")
            if QDRANT_URL:
                self.QDRANT_URL = QDRANT_URL
            else:
                self.QDRANT_URL = None
        except Exception:
            self.QDRANT_URL = None
        if not self.QDRANT_URL:
            logger.warning(
                "Qdrant URL is not set in .env, we will default to the memory as storage"
            )

    def _setup_app_settings(self) -> None:
        """Reglages de tous les modules (sprint 0, M5). Lus dans .env, avec une valeur par defaut."""

        def _float(key: str, default: float) -> float:
            return float(os.getenv(key, default))

        backend_dir = Path(__file__).resolve().parent.parent
        self.BACKEND_DIR = backend_dir
        self.DATA_DIR = Path(os.getenv("DATA_DIR", backend_dir / "data"))
        self.MONUMENTS_DIR = backend_dir / "monuments"

        # M1 - reconnaissance (valeurs de depart ; M1 les calibre sur le jeu de test)
        self.LANDMARKS_COLLECTION = os.getenv("LANDMARKS_COLLECTION", "landmarks")
        self.CLIP_MODEL = os.getenv("CLIP_MODEL", "ViT-B-32")
        self.CLIP_PRETRAINED = os.getenv("CLIP_PRETRAINED", "laion2b_s34b_b79k")
        self.LANDMARK_THRESHOLD_HI = _float("LANDMARK_THRESHOLD_HI", 0.85)
        self.LANDMARK_THRESHOLD_LO = _float("LANDMARK_THRESHOLD_LO", 0.60)
        self.LANDMARK_MARGIN = _float("LANDMARK_MARGIN", 0.05)

        # M2 - connaissances et dialogue
        self.KNOWLEDGE_COLLECTION = os.getenv("KNOWLEDGE_COLLECTION", "knowledge")
        self.TEXT_EMBEDDING_MODEL = os.getenv("TEXT_EMBEDDING_MODEL", "intfloat/multilingual-e5-small")
        self.RETRIEVAL_MIN_SCORE = _float("RETRIEVAL_MIN_SCORE", 0.869)
        self.LLM_MODEL = os.getenv("LLM_MODEL", "openai/gpt-oss-120b")
        self.LLM_TEMPERATURE = _float("LLM_TEMPERATURE", 0.3)

        # M3 - itineraire
        self.ROUTING_PROVIDER = os.getenv("ROUTING_PROVIDER", "haversine")  # haversine | osrm
        self.ROUTING_URL = os.getenv("ROUTING_URL", "https://router.project-osrm.org")

        # M5 - plateforme
        self.DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./data/app.db")
        self.JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-a-changer")
        self.JWT_ACCESS_MINUTES = int(os.getenv("JWT_ACCESS_MINUTES", 15))
        self.JWT_REFRESH_DAYS = int(os.getenv("JWT_REFRESH_DAYS", 7))
        self.MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", 8))
        self.AUTH_RATE_LIMIT = int(os.getenv("AUTH_RATE_LIMIT", 20))
        self.LANDMARK_RATE_LIMIT = int(os.getenv("LANDMARK_RATE_LIMIT", 30))
        self.RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", 60))
        self.CORS_ORIGINS = [
            o.strip()
            for o in os.getenv(
                "CORS_ORIGINS", "http://localhost:8081,http://localhost:19006,http://localhost:3000"
            ).split(",")
            if o.strip()
        ]
        if self.JWT_SECRET == "dev-secret-a-changer":
            logger.warning("JWT_SECRET par defaut : a changer hors developpement")

config = Config()
