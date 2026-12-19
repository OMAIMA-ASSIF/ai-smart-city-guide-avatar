from pipecat.frames.frames import (
    Frame,
    TranscriptionFrame,
    InterimTranscriptionFrame,
    OutputTransportMessageFrame,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

class STTForwarder(FrameProcessor):
    """Forwards STT results to client"""

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        # Interim STT
        if isinstance(frame, InterimTranscriptionFrame):
            await self.push_frame(
                OutputTransportMessageFrame(
                    message={
                        "type": "stt_interim",
                        "text": frame.text,
                    }
                )
            )

        # Final STT
        elif isinstance(frame, TranscriptionFrame):
            await self.push_frame(
                OutputTransportMessageFrame(
                    message={
                        "type": "stt_final",
                        "text": frame.text,
                    }
                )
            )

        # Always pass frame along
        await self.push_frame(frame, direction)