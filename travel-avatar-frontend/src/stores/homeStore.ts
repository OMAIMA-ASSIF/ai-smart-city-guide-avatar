import i18n from 'i18next';
import { create } from 'zustand';
import { applyDocumentDirection } from '../i18n/i18n';
import type { Language } from '../types/messages';
import { useGuideStore } from './guideStore';

interface HomeState {
    // State
    language: Language;
    isRecording: boolean;

    // Actions
    setLanguage: (lang: Language) => void;
    toggleRecording: () => void;
    startRecording: () => void;
    stopRecording: () => void;
}

const normalizeLanguage = (lang: string | undefined): Language => {
    if (lang === 'en' || lang === 'fr' || lang === 'ar') return lang;
    return 'fr';
};

/**
 * Zustand Home Store
 * Manages home page state including language selection and audio recording
 */
export const useHomeStore = create<HomeState>((set) => ({
    // Initial state - sync with i18n
    language: normalizeLanguage(i18n.language),
    isRecording: false,

    /**
     * Set the current language and sync with i18n, document RTL direction, and guide preferences
     */
    setLanguage: (lang: Language) => {
        const normalized = normalizeLanguage(lang);
        void i18n.changeLanguage(normalized);
        applyDocumentDirection(normalized);
        const guideState = useGuideStore.getState();
        if (guideState.preferences && guideState.preferences.language !== normalized) {
            guideState.setPreferences({
                ...guideState.preferences,
                language: normalized,
            });
        }
        set({ language: normalized });
    },

    /**
     * Toggle recording state
     */
    toggleRecording: () => {
        set((state) => ({ isRecording: !state.isRecording }));
    },

    /**
     * Start recording
     */
    startRecording: () => {
        set({ isRecording: true });
    },

    /**
     * Stop recording
     */
    stopRecording: () => {
        set({ isRecording: false });
    },
}));

export default useHomeStore;

