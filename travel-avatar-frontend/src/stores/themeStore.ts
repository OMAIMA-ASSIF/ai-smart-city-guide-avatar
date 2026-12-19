import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';
import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeState {
    mode: ThemeMode;
    colorScheme: 'light' | 'dark';
    setMode: (mode: ThemeMode) => void;
    initializeTheme: () => Promise<void>;
}

const THEME_STORAGE_KEY = 'app_theme_mode';

const getSystemColorScheme = (): 'light' | 'dark' => {
    const scheme = Appearance.getColorScheme();
    return scheme === 'dark' ? 'dark' : 'light';
};

const resolveColorScheme = (mode: ThemeMode): 'light' | 'dark' => {
    if (mode === 'system') {
        return getSystemColorScheme();
    }
    return mode;
};

export const useThemeStore = create<ThemeState>((set, get) => ({
    mode: 'dark', // Default to dark mode
    colorScheme: 'dark',

    setMode: async (mode: ThemeMode) => {
        const colorScheme = resolveColorScheme(mode);
        set({ mode, colorScheme });

        try {
            await SecureStore.setItemAsync(THEME_STORAGE_KEY, mode);
        } catch (error) {
            console.warn('Failed to save theme preference:', error);
        }
    },

    initializeTheme: async () => {
        try {
            const savedMode = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
            if (savedMode && ['light', 'dark', 'system'].includes(savedMode)) {
                const mode = savedMode as ThemeMode;
                const colorScheme = resolveColorScheme(mode);
                set({ mode, colorScheme });
            }
        } catch (error) {
            console.warn('Failed to load theme preference:', error);
        }

        // Listen for system theme changes
        Appearance.addChangeListener(({ colorScheme }) => {
            const currentMode = get().mode;
            if (currentMode === 'system') {
                set({ colorScheme: colorScheme === 'dark' ? 'dark' : 'light' });
            }
        });
    },
}));

// Hook to get theme-aware colors
export const useThemeColors = () => {
    const { colorScheme } = useThemeStore();

    return {
        isDark: colorScheme === 'dark',
        colors: colorScheme === 'dark' ? darkColors : lightColors,
    };
};

export const darkColors = {
    bg: {
        primary: '#0f172a',
        secondary: '#1e293b',
        surface: 'rgba(30, 41, 59, 0.6)',
        elevated: 'rgba(51, 65, 85, 0.8)',
    },
    text: {
        primary: '#ffffff',
        secondary: '#cbd5e1', // Slate 300 (was 400)
        muted: '#94a3b8',    // Slate 400 (was 500)
    },
    border: {
        default: '#334155',
        subtle: 'rgba(71, 85, 105, 0.4)',
    },
    accent: {
        primary: '#0ea5e9',
        hover: '#38bdf8',
        muted: 'rgba(14, 165, 233, 0.15)',
    },
    status: {
        success: '#10b981',
        error: '#ef4444',
        warning: '#f59e0b',
    },
};

export const lightColors = {
    bg: {
        primary: '#f8fafc',
        secondary: '#ffffff',
        surface: 'rgba(241, 245, 249, 0.8)',
        elevated: '#ffffff',
    },
    text: {
        primary: '#0f172a',
        secondary: '#334155', // Slate 700 (was 600)
        muted: '#64748b',    // Slate 500 (was 400)
    },
    border: {
        default: '#e2e8f0',
        subtle: 'rgba(226, 232, 240, 0.6)',
    },
    accent: {
        primary: '#0284c7',
        hover: '#0ea5e9',
        muted: 'rgba(2, 132, 199, 0.1)',
    },
    status: {
        success: '#059669',
        error: '#dc2626',
        warning: '#d97706',
    },
};
