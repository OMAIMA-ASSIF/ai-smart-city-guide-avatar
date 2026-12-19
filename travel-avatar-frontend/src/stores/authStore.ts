import { create } from 'zustand';
import { authService } from '../services/authService';
import {
    AuthResponse,
    AuthState,
    LoginCredentials,
    RegisterData,
    User,
} from '../types/auth';
import { AppError, ErrorType, parseApiError } from '../utils/errorHandler';
import * as Storage from '../utils/storage';

interface AuthActions {
    login: (credentials: LoginCredentials) => Promise<void>;
    register: (data: RegisterData) => Promise<void>;
    logout: () => Promise<void>;
    hydrateAuth: () => Promise<void>;
    refreshProfile: () => Promise<void>;
    clearAuth: () => void;
    clearError: () => void;
    setLoading: (loading: boolean) => void;
}

type AuthStore = AuthState & AuthActions;

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';
const USER_KEY = 'user';

async function persistSession(response: AuthResponse): Promise<void> {
    await Promise.all([
        Storage.setItemAsync(ACCESS_TOKEN_KEY, response.tokens.accessToken),
        Storage.setItemAsync(REFRESH_TOKEN_KEY, response.tokens.refreshToken),
        Storage.setItemAsync(USER_KEY, JSON.stringify(response.user)),
    ]);
}

/**
 * Zustand Auth Store
 * Gère l'état d'authentification et la persistance dans SecureStore (mobile) / localStorage (web).
 */
export const useAuthStore = create<AuthStore>((set, get) => ({
    user: null,
    accessToken: null,
    refreshToken: null,
    stats: null,
    isAuthenticated: false,
    isLoading: true,
    profileLoading: false,
    profileError: null,
    error: null,

    login: async (credentials: LoginCredentials) => {
        set({ isLoading: true, error: null });
        try {
            const response = await authService.login(credentials);
            await persistSession(response);
            set({
                user: response.user,
                accessToken: response.tokens.accessToken,
                refreshToken: response.tokens.refreshToken,
                stats: null,
                isAuthenticated: true,
                isLoading: false,
                profileLoading: false,
                profileError: null,
                error: null,
            });
        } catch (error) {
            const appError: AppError = parseApiError(error);
            set({
                isLoading: false,
                error: appError.code,
                isAuthenticated: false,
            });
            throw appError;
        }
    },

    register: async (data: RegisterData) => {
        set({ isLoading: true, error: null });
        try {
            const response = await authService.register(data);
            await persistSession(response);
            set({
                user: response.user,
                accessToken: response.tokens.accessToken,
                refreshToken: response.tokens.refreshToken,
                stats: null,
                isAuthenticated: true,
                isLoading: false,
                profileLoading: false,
                profileError: null,
                error: null,
            });
        } catch (error) {
            const appError: AppError = parseApiError(error);
            set({
                isLoading: false,
                error: appError.code,
                isAuthenticated: false,
            });
            throw appError;
        }
    },

    logout: async () => {
        set({ isLoading: true });
        try {
            await authService.logout();
        } catch (error) {
            // La déconnexion locale doit toujours aboutir.
            console.error('Erreur lors de la déconnexion API :', error);
        }
        await Promise.all([
            Storage.deleteItemAsync(ACCESS_TOKEN_KEY),
            Storage.deleteItemAsync(REFRESH_TOKEN_KEY),
            Storage.deleteItemAsync(USER_KEY),
        ]);
        set({
            user: null,
            accessToken: null,
            refreshToken: null,
            stats: null,
            isAuthenticated: false,
            isLoading: false,
            profileLoading: false,
            profileError: null,
            error: null,
        });
    },

    hydrateAuth: async () => {
        set({ isLoading: true, profileError: null });
        try {
            const [accessToken, refreshToken, userStr] = await Promise.all([
                Storage.getItemAsync(ACCESS_TOKEN_KEY),
                Storage.getItemAsync(REFRESH_TOKEN_KEY),
                Storage.getItemAsync(USER_KEY),
            ]);

            if (!accessToken || !refreshToken || !userStr) {
                set({
                    user: null,
                    accessToken: null,
                    refreshToken: null,
                    stats: null,
                    isAuthenticated: false,
                    isLoading: false,
                    profileLoading: false,
                    profileError: null,
                });
                return;
            }

            let cachedUser: User | null = null;
            try {
                cachedUser = JSON.parse(userStr) as User;
            } catch {
                cachedUser = null;
            }

            if (!cachedUser) {
                await Promise.all([
                    Storage.deleteItemAsync(ACCESS_TOKEN_KEY),
                    Storage.deleteItemAsync(REFRESH_TOKEN_KEY),
                    Storage.deleteItemAsync(USER_KEY),
                ]);
                set({
                    user: null,
                    accessToken: null,
                    refreshToken: null,
                    stats: null,
                    isAuthenticated: false,
                    isLoading: false,
                    profileLoading: false,
                    profileError: null,
                });
                return;
            }

            // Session restaurée immédiatement depuis le stockage, puis validée via GET /me.
            set({
                user: cachedUser,
                accessToken,
                refreshToken,
                isAuthenticated: true,
                isLoading: false,
                profileLoading: true,
            });

            try {
                const { user, stats } = await authService.getMe();
                await Storage.setItemAsync(USER_KEY, JSON.stringify(user));
                set({
                    user,
                    stats,
                    profileLoading: false,
                    profileError: null,
                });
            } catch (error) {
                const appError = parseApiError(error);
                if (appError.type === ErrorType.UNAUTHORIZED) {
                    await get().logout();
                    return;
                }
                // Backend injoignable : on conserve la session en cache et on signalera l'erreur.
                set({ profileLoading: false, profileError: appError.code });
            }
        } catch (error) {
            console.error('Erreur lors de l\'hydratation de l\'authentification :', error);
            set({
                user: null,
                accessToken: null,
                refreshToken: null,
                stats: null,
                isAuthenticated: false,
                isLoading: false,
                profileLoading: false,
                profileError: null,
            });
        }
    },

    refreshProfile: async () => {
        if (!get().isAuthenticated) return;
        set({ profileLoading: true, profileError: null });
        try {
            const { user, stats } = await authService.getMe();
            await Storage.setItemAsync(USER_KEY, JSON.stringify(user));
            set({
                user,
                stats,
                profileLoading: false,
                profileError: null,
            });
        } catch (error) {
            const appError = parseApiError(error);
            if (appError.type === ErrorType.UNAUTHORIZED) {
                await get().logout();
                return;
            }
            set({ profileLoading: false, profileError: appError.code });
        }
    },

    clearAuth: () => {
        set({
            user: null,
            accessToken: null,
            refreshToken: null,
            stats: null,
            isAuthenticated: false,
            isLoading: false,
            profileLoading: false,
            profileError: null,
            error: null,
        });
    },

    clearError: () => {
        set({ error: null });
    },

    setLoading: (loading: boolean) => {
        set({ isLoading: loading });
    },
}));

export default useAuthStore;
