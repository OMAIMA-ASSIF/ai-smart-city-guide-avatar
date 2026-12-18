from dotenv import load_dotenv
import os
from loguru import logger

load_dotenv()


class Config:
    def __init__(self):
        # Required service configurations
        self._setup_groq()
        self._setup_heygen()
        self._set_tavily()
        self._setup_google_maps()

        # Optional LangSmith configuration
        self._setup_langsmith()
        self._setup_qdrant()

    def _get_required_env(self, key: str) -> str:
        """Get required environment variable or raise error if not found."""
        value = os.getenv(key)
        if not value:
            raise ValueError(f"{key} environment variable is not set.")
        return value

    def _setup_heygen(self) -> None:
        """Setup Groq configuration."""
        self.HEYGEN_LIVE_AVATAR_API_KEY = self._get_required_env(
            "HEYGEN_LIVE_AVATAR_API_KEY"
        )

    def _setup_google_maps(self) -> None:
        """Setup Google Maps configuration."""
        self.GOOGLE_MAPS_API_KEY = self._get_required_env(
            "GOOGLE_MAPS_API_KEY"
        )

    def _setup_groq(self) -> None:
        """Setup heygen configuration."""
        self.GROQ_API_KEY = self._get_required_env("GROQ_API_KEY")

    def _set_tavily(self) -> None:
        """Setup heygen configuration."""
        self.TAVILY_API_KEY = self._get_required_env("TAVILY_API_KEY")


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

config = Config()
