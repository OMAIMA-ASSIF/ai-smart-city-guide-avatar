import type { GuideState } from '../stores/guideStore';
import type { Itinerary } from '../types/itinerary';
import {
    isServerMessage,
    MessageType,
    type GeocodeLocation,
    type Gesture,
    type LandmarkResult,
    type ServerMessage,
} from '../types/messages';

export interface DispatchResult {
    handled: boolean;
    type: ServerMessage['type'] | null;
}

const VALID_LANDMARK_STATUSES = new Set<LandmarkResult['status']>([
    'recognized',
    'uncertain',
    'unknown',
]);

const VALID_GESTURES = new Set<Gesture>(['point', 'wave', 'none']);

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isValidGeocodeLocation(value: unknown): value is GeocodeLocation {
    if (!isRecord(value)) return false;
    return (
        isFiniteNumber(value.lat) &&
        isFiniteNumber(value.lng) &&
        typeof value.name === 'string' &&
        typeof value.desc === 'string'
    );
}

/**
 * Pure dispatcher that validates incoming WebRTC DataChannel JSON messages
 * and applies matching state updates to the shared guide store.
 * Unknown or malformed messages are safely ignored.
 */
export function dispatchServerMessage(raw: unknown, store: GuideState): DispatchResult {
    if (!isServerMessage(raw)) {
        return { handled: false, type: null };
    }

    const record = raw as unknown as Record<string, unknown>;

    switch (raw.type) {
        case MessageType.SttInterim: {
            const text = typeof raw.text === 'string' ? raw.text : '';
            store.setSttInterim(text);
            if (text.trim().length > 0) {
                store.setAvatarInteractionState('listening');
            }
            return { handled: true, type: raw.type };
        }

        case MessageType.SttFinal: {
            store.setSttInterim('');
            store.setAvatarInteractionState('thinking');
            return { handled: true, type: raw.type };
        }

        case MessageType.LlmChunk: {
            if (typeof raw.text !== 'string') {
                return { handled: false, type: raw.type };
            }
            store.setAvatarInteractionState('speaking');
            return { handled: true, type: raw.type };
        }

        case MessageType.LlmComplete: {
            // Do not treat llm_complete as proof audio playback finished.
            if (store.avatarInteractionState !== 'guiding' && !store.isAudioSpeaking) {
                store.setAvatarInteractionState('idle');
            }
            return { handled: true, type: raw.type };
        }

        case MessageType.GeocodeData: {
            if (!Array.isArray(raw.locations)) {
                return { handled: false, type: raw.type };
            }
            const validLocations = raw.locations.filter(isValidGeocodeLocation);
            store.setGeocodeLocations(validLocations);
            return { handled: true, type: raw.type };
        }

        case MessageType.LandmarkResult: {
            if (
                typeof raw.status !== 'string' ||
                !VALID_LANDMARK_STATUSES.has(raw.status as LandmarkResult['status']) ||
                !isRecord(raw.thresholds) ||
                !Array.isArray(raw.top_k)
            ) {
                return { handled: false, type: raw.type };
            }
            const { type: _type, ...landmarkPayload } = record;
            void _type;
            store.setLandmarkResult(landmarkPayload as unknown as LandmarkResult);
            return { handled: true, type: raw.type };
        }

        case MessageType.Sources: {
            if (typeof raw.answer_id !== 'string' || !Array.isArray(raw.items)) {
                return { handled: false, type: raw.type };
            }
            store.setSources({
                answer_id: raw.answer_id,
                items: raw.items,
            });
            return { handled: true, type: raw.type };
        }

        case MessageType.ItineraryData: {
            if (
                typeof raw.itinerary_id !== 'string' ||
                !Array.isArray(raw.days) ||
                !isRecord(raw.summary) ||
                !isRecord(raw.geojson)
            ) {
                return { handled: false, type: raw.type };
            }
            const { type: _type, ...itineraryPayload } = record;
            void _type;
            store.setItinerary(itineraryPayload as unknown as Itinerary, 'webrtc');
            return { handled: true, type: raw.type };
        }

        case MessageType.StepFocus: {
            if (
                typeof raw.itinerary_id !== 'string' ||
                !isNonNegativeInt(raw.day) ||
                !isNonNegativeInt(raw.index) ||
                typeof raw.poi_id !== 'string' ||
                !isFiniteNumber(raw.lat) ||
                !isFiniteNumber(raw.lng) ||
                typeof raw.speech_id !== 'string'
            ) {
                return { handled: false, type: raw.type };
            }
            const gesture: Gesture = VALID_GESTURES.has(raw.gesture) ? raw.gesture : 'point';
            store.focusStep({
                itinerary_id: raw.itinerary_id,
                day: raw.day,
                index: raw.index,
                poi_id: raw.poi_id,
                lat: raw.lat,
                lng: raw.lng,
                gesture,
                speech_id: raw.speech_id,
            });
            return { handled: true, type: raw.type };
        }

        case MessageType.StepDone: {
            if (typeof raw.itinerary_id !== 'string' || !isNonNegativeInt(raw.index)) {
                return { handled: false, type: raw.type };
            }
            store.markStepDone({
                itinerary_id: raw.itinerary_id,
                index: raw.index,
            });
            return { handled: true, type: raw.type };
        }

        default:
            return { handled: false, type: null };
    }
}
