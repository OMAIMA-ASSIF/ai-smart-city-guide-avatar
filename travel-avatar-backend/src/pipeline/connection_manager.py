from typing import Dict, Optional
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection


class ConnectionManager:
    """Manages WebRTC connections."""

    def __init__(self):
        self.connections: Dict[str, SmallWebRTCConnection] = {}

    def add_connection(self, pc_id: str, connection: SmallWebRTCConnection) -> None:
        """Add a new WebRTC connection."""
        self.connections[pc_id] = connection

    def remove_connection(self, pc_id: str) -> None:
        """Remove a WebRTC connection."""
        self.connections.pop(pc_id, None)

    def get_connection(self, pc_id: str) -> Optional[SmallWebRTCConnection]:
        """Get a WebRTC connection by ID."""
        return self.connections.get(pc_id)
