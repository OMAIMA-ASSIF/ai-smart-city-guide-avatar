"""Session-local guided tour. Playback completion is reported by the output transport."""

import asyncio
import re
from uuid import uuid4

from loguru import logger

from src.pipeline.messages import StepFocus
from src.planner.models import Itinerary
from src.planner.narration import build_step_script


def voice_control(text):
    command = text.casefold().strip().strip(".!?؟").strip()
    commands = {"start tour": "start", "start the tour": "start", "commencer la visite": "start",
                "ابدأ الجولة": "start", "next": "next", "suivant": "next", "التالي": "next",
                "previous": "previous", "précédent": "previous", "السابق": "previous",
                "repeat": "repeat", "répéter": "repeat", "répète": "repeat", "كرر": "repeat"}
    if command in commands:
        return commands[command], None
    match = re.fullmatch(r"(?:go to (?:stop |step )?|aller à l'étape |étape |المحطة )(\d+)", command)
    return ("goto", int(match[1]) - 1) if match else None


class ItineraryNarrator:
    def __init__(self, session, *, speak, done, interrupt, render, retriever=None):
        self.session = session
        self.speak = speak
        self.done = done
        self.interrupt = interrupt
        self.render = render
        self.retriever = retriever
        self._task = None
        self._completion = None
        self._speech_id = None
        self._controls = asyncio.Lock()

    def pause(self):
        self._speech_id = None
        if self._task and not self._task.done():
            self._task.cancel()

    def playback_finished(self, speech_id):
        if speech_id and speech_id == self._speech_id and self._completion and not self._completion.done():
            self._completion.set_result(None)

    async def start(self):
        return await self.handle_control("goto", 0)

    async def handle_control(self, action, index=None):
        async with self._controls:
            data = self.session.itinerary
            if not data:
                return False
            trip = Itinerary.model_validate(data)
            steps = [(day, step) for day in trip.days for step in day.steps]
            current = self.session.step_index
            target = {"next": current + 1, "previous": current - 1, "repeat": current, "goto": index}.get(action)
            if target is None or not (0 <= target < len(steps)):
                return False
            speaking = self._speech_id is not None
            self.pause()
            if speaking:
                await self.interrupt()
            self.session.step_index = target
            self._task = asyncio.create_task(self._tour(data, steps, target))
            return True

    async def _tour(self, data, steps, start):
        try:
            for day, step in steps[start:]:
                if self.session.itinerary is not data:
                    return
                language = self.session.language
                script = await asyncio.to_thread(build_step_script, day.day, step, day.city_id,
                                                 language, self.retriever)
                text = script.facts
                if script.passages:
                    try:
                        text = await asyncio.wait_for(self.render(script, language), timeout=12) or text
                    except Exception as exc:
                        logger.warning("Using itinerary facts for narration: {}", type(exc).__name__)
                if self.session.itinerary is not data:
                    return
                focus = StepFocus(itinerary_id=data["itinerary_id"], day=day.day, index=step.index,
                                  poi_id=step.poi.id, lat=step.poi.lat, lng=step.poi.lng, speech_id=str(uuid4()))
                self.session.step_index = step.index
                self._completion = asyncio.get_running_loop().create_future()
                self._speech_id = focus.speech_id
                await self.speak(focus, text)
                await asyncio.wait_for(self._completion, timeout=90)
                self._speech_id = None
                if self.session.itinerary is not data:
                    return
                await self.done(focus)
        except asyncio.TimeoutError:
            logger.warning("Tour paused: no playback completion signal")
        except Exception as exc:
            logger.warning("Tour paused: {}", type(exc).__name__)
        finally:
            if self._task is asyncio.current_task():
                self._speech_id = None

    async def close(self):
        self.pause()
        if self._task:
            await asyncio.gather(self._task, return_exceptions=True)
