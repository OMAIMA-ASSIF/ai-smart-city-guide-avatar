import i18n from 'i18next';
import { create } from 'zustand';

type Language = 'en' | 'fr';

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

/**
 * Zustand Home Store
 * Manages home page state including language selection and audio recording
 */
export const useHomeStore = create<HomeState>((set) => ({
    // Initial state - sync with i18n
    language: (i18n.language as Language) || 'en',
    isRecording: false,

    /**
     * Set the current language and sync with i18n
     */
    setLanguage: (lang: Language) => {
        i18n.changeLanguage(lang);
        set({ language: lang });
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

