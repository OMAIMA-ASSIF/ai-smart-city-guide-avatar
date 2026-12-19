from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger
import uvicorn
from contextlib import asynccontextmanager
from pathlib import Path

from .api import ROUTERS
from .config import config
from .db.session import init_db
from .pipeline import ConnectionManager, BotRunner
from .routers.webrtc import setup_webrtc_router
from src.rag.monument_classifier import MonumentClassifier


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting up...")

    # Base de donnees (auth, profils, itineraires sauvegardes)
    init_db()

    # Initialize monument classifier ONCE and load embeddings
    classifier = MonumentClassifier()
    MONUMENTS_DIR = Path(__file__).resolve().parent.parent / "monuments"
    classifier.load_monuments(str(MONUMENTS_DIR))

    # Create connection manager and bot runner with classifier dependency
    connection_manager = ConnectionManager()
    bot_runner = BotRunner(connection_manager, classifier=classifier)

    # Store all dependencies in app state for access in routes
    app.state.classifier = classifier
    app.state.connection_manager = connection_manager
    app.state.bot_runner = bot_runner

    yield

    # Shutdown
    logger.info("Shutting down...")
# Create FastAPI app
app = FastAPI(
    title="Morocco Travel Assistant API",
    description="Voice assistant for Morocco travel guidance",
    version="1.0.0",
    lifespan=lifespan,
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Setup and include WebRTC router
webrtc_router = setup_webrtc_router()
app.include_router(webrtc_router, tags=["WebRTC"])

for router in ROUTERS:
    app.include_router(router)


def main():
    """Start the FastAPI server with WebRTC support."""
    try:
        logger.info("🚀 Starting Morocco Travel Assistant server")
        uvicorn.run("src.main:app", host="0.0.0.0", port=3001, reload=False)
    finally:
        pass


if __name__ == "__main__":
    main()
