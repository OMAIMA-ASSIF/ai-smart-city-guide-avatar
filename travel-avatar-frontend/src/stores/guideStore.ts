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

export interface GuideStoreData {
    landmarkResult: LandmarkResult | null;
    sources: SourcesPayload | null;
    sourcesByAnswer: Record<string, SourceItem[]>;
    itinerary: Itinerary | null;
    activeStep: StepFocusPayload | null;
    completedStepIndices: number[];
    geocodeLocations: GeocodeLocation[];
    sttInterim: string;
    avatarGesture: Gesture;
    avatarInteractionState: AvatarInteractionState;
    preferences: Preferences | null;
    isWebRTCConnected: boolean;
    sendStepControlAction: ((action: StepControlAction, index?: number) => Promise<boolean>) | null;
    sendPreferencesAction: ((preferences: Preferences) => Promise<boolean>) | null;
}

export interface GuideStoreActions {
    setLandmarkResult: (result: LandmarkResult | null) => void;
    setSources: (payload: SourcesPayload) => void;
    setItinerary: (itinerary: Itinerary | null) => void;
    focusStep: (focus: StepFocusPayload) => void;
    markStepDone: (done: StepDonePayload) => void;
    setGeocodeLocations: (locations: GeocodeLocation[]) => void;
    setSttInterim: (text: string) => void;
    setAvatarGesture: (gesture: Gesture) => void;
    setAvatarInteractionState: (state: AvatarInteractionState) => void;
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
    'activeStep' | 'completedStepIndices' | 'avatarGesture' | 'avatarInteractionState'
> = {
    activeStep: null,
    completedStepIndices: [],
    avatarGesture: 'none',
    avatarInteractionState: 'idle',
};

const INITIAL_SESSION_STATE: Omit<
    GuideStoreData,
    'preferences' | 'isWebRTCConnected' | 'sendStepControlAction' | 'sendPreferencesAction'
> = {
    landmarkResult: null,
    sources: null,
    sourcesByAnswer: {},
    itinerary: null,
    geocodeLocations: [],
    sttInterim: '',
    ...INITIAL_TOUR_STATE,
};

export const useGuideStore = create<GuideState>((set) => ({
    ...INITIAL_SESSION_STATE,
    preferences: null,
    isWebRTCConnected: false,
    sendStepControlAction: null,
    sendPreferencesAction: null,

    setLandmarkResult: (result) =>
        set({
            landmarkResult: result,
            avatarGesture: result?.status === 'recognized' ? 'point' : 'none',
        }),

    setSources: (payload) =>
        set((state) => ({
            sources: payload,
            sourcesByAnswer: {
                ...state.sourcesByAnswer,
                [payload.answer_id]: payload.items,
            },
        })),

    setItinerary: (itinerary) =>
        set({
            itinerary,
            activeStep: null,
            completedStepIndices: [],
            avatarGesture: 'none',
        }),

    focusStep: (focus) =>
        set((state) => {
            if (state.itinerary && state.itinerary.itinerary_id !== focus.itinerary_id) {
                return state;
            }
            return {
                activeStep: focus,
                avatarGesture: focus.gesture,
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
                avatarInteractionState: isCurrentStep ? 'idle' : state.avatarInteractionState,
            };
        }),

    setGeocodeLocations: (locations) => set({ geocodeLocations: locations }),

    setSttInterim: (text) => set({ sttInterim: text }),

    setAvatarGesture: (gesture) => set({ avatarGesture: gesture }),

    setAvatarInteractionState: (avatarInteractionState) => set({ avatarInteractionState }),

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
