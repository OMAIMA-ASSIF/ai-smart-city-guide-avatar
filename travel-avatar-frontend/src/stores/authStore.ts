import { create } from 'zustand';
import { authService } from '../services/authService';
import { AuthState, LoginCredentials, RegisterData, User } from '../types/auth';
import { AppError, parseApiError } from '../utils/errorHandler';
import * as SecureStore from '../utils/storage';

interface AuthActions {
    // Actions
    login: (credentials: LoginCredentials) => Promise<void>;
    register: (data: RegisterData) => Promise<void>;
    logout: () => Promise<void>;
    hydrateAuth: () => Promise<void>;
    clearError: () => void;
    setLoading: (loading: boolean) => void;
}

type AuthStore = AuthState & AuthActions;

/**
 * Zustand Auth Store
 * Manages authentication state with SecureStore persistence
 */
export const useAuthStore = create<AuthStore>((set, get) => ({
    // Initial state
    user: null,
    accessToken: null,
    refreshToken: null,
    isAuthenticated: false,
    isLoading: true, // Start with loading to hydrate
    error: null,

    /**
     * Login with credentials
     */
    login: async (credentials: LoginCredentials) => {
        set({ isLoading: true, error: null });

        try {
            const response = await authService.login(credentials);

            // Store tokens securely
            await SecureStore.setItemAsync('accessToken', response.tokens.accessToken);
            await SecureStore.setItemAsync('refreshToken', response.tokens.refreshToken);
            await SecureStore.setItemAsync('user', JSON.stringify(response.user));

            set({
                user: response.user,
                accessToken: response.tokens.accessToken,
                refreshToken: response.tokens.refreshToken,
                isAuthenticated: true,
                isLoading: false,
                error: null,
            });
        } catch (error) {
            const appError: AppError = parseApiError(error);
            set({
                isLoading: false,
                error: appError.message,
                isAuthenticated: false,
            });
            throw appError;
        }
    },

    /**
     * Register new user
     */
    register: async (data: RegisterData) => {
        set({ isLoading: true, error: null });

        try {
            const response = await authService.register(data);

            // Store tokens securely
            await SecureStore.setItemAsync('accessToken', response.tokens.accessToken);
            await SecureStore.setItemAsync('refreshToken', response.tokens.refreshToken);
            await SecureStore.setItemAsync('user', JSON.stringify(response.user));

            set({
                user: response.user,
                accessToken: response.tokens.accessToken,
                refreshToken: response.tokens.refreshToken,
                isAuthenticated: true,
                isLoading: false,
                error: null,
            });
        } catch (error) {
            const appError: AppError = parseApiError(error);
            set({
                isLoading: false,
                error: appError.message,
                isAuthenticated: false,
            });
            throw appError;
        }
    },

    /**
     * Logout user
     */
    logout: async () => {
        set({ isLoading: true });

        try {
            await authService.logout();
        } catch (error) {
            // Continue with local logout even if API call fails
            console.error('Logout API error:', error);
        }

        // Clear secure storage
        await SecureStore.deleteItemAsync('accessToken');
        await SecureStore.deleteItemAsync('refreshToken');
        await SecureStore.deleteItemAsync('user');

        set({
            user: null,
            accessToken: null,
            refreshToken: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
        });
    },

    /**
     * Hydrate auth state from SecureStore on app start
     */
    hydrateAuth: async () => {
        set({ isLoading: true });

        try {
            const [accessToken, refreshToken, userStr] = await Promise.all([
                SecureStore.getItemAsync('accessToken'),
                SecureStore.getItemAsync('refreshToken'),
                SecureStore.getItemAsync('user'),
            ]);

            if (accessToken && refreshToken && userStr) {
                const user = JSON.parse(userStr) as User;

                set({
                    user,
                    accessToken,
                    refreshToken,
                    isAuthenticated: true,
                    isLoading: false,
                });
            } else {
                set({
                    isLoading: false,
                    isAuthenticated: false,
                });
            }
        } catch (error) {
            console.error('Error hydrating auth:', error);
            set({
                isLoading: false,
                isAuthenticated: false,
            });
        }
    },

    /**
     * Clear error state
     */
    clearError: () => {
        set({ error: null });
    },

    /**
     * Set loading state
     */
    setLoading: (loading: boolean) => {
        set({ isLoading: loading });
    },
}));

export default useAuthStore;
