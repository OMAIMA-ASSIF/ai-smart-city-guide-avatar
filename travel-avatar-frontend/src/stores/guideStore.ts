import { create } from 'zustand';
import type { Itinerary } from '../types/itinerary';
import type {
    GeocodeLocation,
    Gesture,
    LandmarkResult,
    Preferences,
    SourceItem,
    SourcesPayload,
    StepDonePayload,
    StepFocusPayload,
} from '../types/messages';

import type { StepControlAction } from '../utils/webrtcMessages';

export type AvatarInteractionState =
    | 'idle'
    | 'listening'
    | 'thinking'
    | 'speaking'
    | 'guiding';

export type AvatarDisplayMode = '3d' | 'video';

export type ItinerarySource = 'webrtc' | 'rest' | null;

let gestureEventSeq = 0;
function nextGestureEventId(prefix: string): string {
    return `${prefix}:${++gestureEventSeq}`;
}

export interface GuideStoreData {
    landmarkResult: LandmarkResult | null;
    sources: SourcesPayload | null;
    sourcesByAnswer: Record<string, SourceItem[]>;
    itinerary: Itinerary | null;
    itinerarySource: ItinerarySource;
    activeStep: StepFocusPayload | null;
    completedStepIndices: number[];
    geocodeLocations: GeocodeLocation[];
    sttInterim: string;
    avatarGesture: Gesture;
    avatarGestureEventId: string | null;
    avatarMode: AvatarDisplayMode;
    avatarInteractionState: AvatarInteractionState;
    isMuted: boolean;
    isAudioSpeaking: boolean;
    preferences: Preferences | null;
    isWebRTCConnected: boolean;
    sendStepControlAction: ((action: StepControlAction, index?: number) => Promise<boolean>) | null;
    sendPreferencesAction: ((preferences: Preferences) => Promise<boolean>) | null;
}

export interface GuideStoreActions {
    setLandmarkResult: (result: LandmarkResult | null) => void;
    setSources: (payload: SourcesPayload) => void;
    setItinerary: (itinerary: Itinerary | null, source?: Exclude<ItinerarySource, null>) => void;
    focusStep: (focus: StepFocusPayload) => void;
    markStepDone: (done: StepDonePayload) => void;
    setGeocodeLocations: (locations: GeocodeLocation[]) => void;
    setSttInterim: (text: string) => void;
    setAvatarGesture: (gesture: Gesture, eventId?: string | null) => void;
    setAvatarMode: (mode: AvatarDisplayMode) => void;
    setAvatarInteractionState: (state: AvatarInteractionState) => void;
    setMuted: (muted: boolean) => void;
    setAudioSpeaking: (speaking: boolean) => void;
    setPreferences: (preferences: Preferences | null) => void;
    setWebRTCBridge: (bridge: {
        isConnected: boolean;
        sendStepControl: ((action: StepControlAction, index?: number) => Promise<boolean>) | null;
        sendPreferences: ((preferences: Preferences) => Promise<boolean>) | null;
    }) => void;
    clearWebRTCBridge: () => void;
    resetTourState: () => void;
    resetSession: (options?: { preservePreferences?: boolean }) => void;
}

export type GuideState = GuideStoreData & GuideStoreActions;

const INITIAL_TOUR_STATE: Pick<
    GuideStoreData,
    'activeStep' | 'completedStepIndices' | 'avatarGesture' | 'avatarGestureEventId' | 'avatarInteractionState'
> = {
    activeStep: null,
    completedStepIndices: [],
    avatarGesture: 'none',
    avatarGestureEventId: null,
    avatarInteractionState: 'idle',
};

const INITIAL_SESSION_STATE: Omit<
    GuideStoreData,
    'preferences' | 'avatarMode' | 'isMuted' | 'isWebRTCConnected' | 'sendStepControlAction' | 'sendPreferencesAction'
> = {
    landmarkResult: null,
    sources: null,
    sourcesByAnswer: {},
    itinerary: null,
    itinerarySource: null,
    geocodeLocations: [],
    sttInterim: '',
    isAudioSpeaking: false,
    ...INITIAL_TOUR_STATE,
};

export const useGuideStore = create<GuideState>((set) => ({
    ...INITIAL_SESSION_STATE,
    preferences: null,
    avatarMode: '3d',
    isMuted: false,
    isWebRTCConnected: false,
    sendStepControlAction: null,
    sendPreferencesAction: null,

    setLandmarkResult: (result) =>
        set({
            landmarkResult: result,
            avatarGesture: result?.status === 'recognized' ? 'point' : 'none',
            avatarGestureEventId:
                result?.status === 'recognized'
                    ? nextGestureEventId(`landmark:${result.image_id ?? result.landmark?.id ?? 'rec'}`)
                    : nextGestureEventId('landmark-clear'),
        }),

    setSources: (payload) =>
        set((state) => ({
            sources: payload,
            sourcesByAnswer: {
                ...state.sourcesByAnswer,
                [payload.answer_id]: payload.items,
            },
        })),

    setItinerary: (itinerary, source) =>
        set({
            itinerary,
            itinerarySource: itinerary ? (source ?? 'webrtc') : null,
            activeStep: null,
            completedStepIndices: [],
            avatarGesture: 'none',
            avatarGestureEventId: null,
        }),

    focusStep: (focus) =>
        set((state) => {
            if (state.itinerary && state.itinerary.itinerary_id !== focus.itinerary_id) {
                return state;
            }
            return {
                activeStep: focus,
                avatarGesture: focus.gesture,
                avatarGestureEventId: focus.speech_id
                    ? `step:${focus.itinerary_id}:${focus.speech_id}`
                    : nextGestureEventId(`step:${focus.itinerary_id}:${focus.index}`),
                avatarInteractionState: 'guiding',
            };
        }),

    markStepDone: (done) =>
        set((state) => {
            if (state.itinerary && state.itinerary.itinerary_id !== done.itinerary_id) {
                return state;
            }
            const nextCompleted = state.completedStepIndices.includes(done.index)
                ? state.completedStepIndices
                : [...state.completedStepIndices, done.index].sort((a, b) => a - b);
            const isCurrentStep = state.activeStep?.index === done.index;
            return {
                completedStepIndices: nextCompleted,
                avatarGesture: 'none',
                avatarGestureEventId: nextGestureEventId(`step-done:${done.itinerary_id}:${done.index}`),
                avatarInteractionState: isCurrentStep ? 'idle' : state.avatarInteractionState,
            };
        }),

    setGeocodeLocations: (locations) => set({ geocodeLocations: locations }),

    setSttInterim: (text) => set({ sttInterim: text }),

    setAvatarGesture: (gesture, eventId) =>
        set({
            avatarGesture: gesture,
            avatarGestureEventId: eventId ?? nextGestureEventId(`gesture:${gesture}`),
        }),

    setAvatarMode: (avatarMode) => set({ avatarMode }),

    setAvatarInteractionState: (avatarInteractionState) => set({ avatarInteractionState }),

    setMuted: (isMuted) => set({ isMuted }),

    setAudioSpeaking: (isAudioSpeaking) => set({ isAudioSpeaking }),

    setPreferences: (preferences) => set({ preferences }),

    setWebRTCBridge: ({ isConnected, sendStepControl, sendPreferences }) =>
        set({
            isWebRTCConnected: isConnected,
            sendStepControlAction: sendStepControl,
            sendPreferencesAction: sendPreferences,
        }),

    clearWebRTCBridge: () =>
        set({
            isWebRTCConnected: false,
            sendStepControlAction: null,
            sendPreferencesAction: null,
        }),

    resetTourState: () => set({ ...INITIAL_TOUR_STATE }),

    resetSession: (options) =>
        set((state) => ({
            ...INITIAL_SESSION_STATE,
            preferences: options?.preservePreferences === false ? null : state.preferences,
        })),
}));

export default useGuideStore;
