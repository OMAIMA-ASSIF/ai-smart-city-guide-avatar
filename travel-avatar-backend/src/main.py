from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger
import uvicorn
from contextlib import asynccontextmanager

from .api import ROUTERS
from .config import config
from .db.checkpointer import get_checkpointer
from .db.session import init_db
from .knowledge import build_retriever
from .pipeline import ConnectionManager, BotRunner
from .planner import build_planner
from .rag.tools_knowledge import set_retriever
from .routers.webrtc import setup_webrtc_router
from .vision import build_recognizer


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting up...")

    # Base de donnees (auth, profils, itineraires sauvegardes)
    init_db()

    # Vrais modules M1 (reconnaissance), M2 (connaissances), M3 (itineraire)
    recognizer = build_recognizer(config)
    retriever = build_retriever(config)
    set_retriever(retriever)
    planner = build_planner(config)

    connection_manager = ConnectionManager()
    app.state.recognizer = recognizer
    app.state.retriever = retriever
    app.state.planner = planner

    # Memoire de conversation SQLite, partagee par tous les graphes de l'agent
    async with get_checkpointer(config=config) as checkpointer:
        app.state.checkpointer = checkpointer
        bot_runner = BotRunner(
            connection_manager,
            recognizer=recognizer,
            retriever=retriever,
            planner=planner,
            checkpointer=checkpointer,
        )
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
