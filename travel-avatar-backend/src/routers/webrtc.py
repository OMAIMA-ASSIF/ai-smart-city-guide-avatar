import json
from fastapi import APIRouter, Request, BackgroundTasks
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection, IceServer
from loguru import logger

from ..pipeline import ServiceFactory

ICE_SERVERS = [
    "stun:stun.l.google.com:19302",
    "stun:stun.l.google.com:5349",
    "stun:stun1.l.google.com:3478",
    "stun:stun1.l.google.com:5349",
    "stun:stun2.l.google.com:19302",
    "stun:stun2.l.google.com:5349",
    "stun:stun3.l.google.com:3478",
    "stun:stun3.l.google.com:5349",
    "stun:stun4.l.google.com:19302",
    "stun:stun4.l.google.com:5349",
]
# Configure ICE servers for NAT traversal
ice_servers = [IceServer(urls=ICE_SERVERS)]

# Create router
router = APIRouter()


def setup_webrtc_router():
    """Setup WebRTC endpoints - dependencies accessed from app state."""

    @router.post("/offer")
    async def handle_offer(request: Request, background_tasks: BackgroundTasks):
        """Handle WebRTC offer from web client and return SDP answer."""
        # Get dependencies from app state
        connection_manager = request.app.state.connection_manager
        bot_runner = request.app.state.bot_runner

        pc_id = request.headers.get("pc_id")

        try:
            data = await request.json()
            language = data.get("language", "en")

            # Extract participant_id from offer, use default if none
            participant_id = data.get("participant_id", "default")

            # Handle existing connections
            if pc_id and (
                existing_connection := connection_manager.get_connection(pc_id)
            ):
                await existing_connection.renegotiate(
                    sdp=data["sdp"], type=data["type"]
                )
                webrtc_connection = existing_connection
            else:
                # Create new WebRTC connection
                webrtc_connection = SmallWebRTCConnection(ice_servers=ice_servers)
                await webrtc_connection.initialize(sdp=data["sdp"], type=data["type"])

                # Setup cleanup handler
                @webrtc_connection.event_handler("closed")
                async def on_closed(connection):
                    connection_manager.remove_connection(connection.pc_id)

                # Create WebRTC transport
                webrtc_transport = ServiceFactory.create_webrtc_transport(
                    webrtc_connection
                )

                # Configure bot parameters
                bot_config = {
                    "transport": webrtc_transport,
                    "language": language,
                    "audio_in_sample_rate": 16000,
                    "audio_out_sample_rate": 16000,
                    "send_welcome": True,
                    "participant_id": participant_id,
                    "session_id": webrtc_connection.pc_id,
                }

                # Start bot in background
                background_tasks.add_task(bot_runner.run_bot, **bot_config)

            # Store connection and return answer
            answer = webrtc_connection.get_answer()
            connection_manager.add_connection(answer["pc_id"], webrtc_connection)

            logger.info(f"✅ WebRTC connection established: {answer['pc_id']}")
            return answer

        except json.JSONDecodeError:
            logger.error("Invalid JSON in request body")
            return {"error": "Invalid JSON format"}
        except Exception as e:
            logger.error(f"Error handling WebRTC offer: {e}")
            return {"error": "Internal server error"}

    @router.get("/health")
    def health_check():
        """Health check endpoint."""
        return {
            "status": "ok",
            "message": "Morocco travel assistant is running",
            "transport": "webrtc",
        }

    return router
