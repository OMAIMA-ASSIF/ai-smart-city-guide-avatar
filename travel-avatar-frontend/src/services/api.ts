import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { ApiError, RefreshApiResponse } from '../types/auth';
import * as Storage from '../utils/storage';

export const API_BASE_URL = (
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    process.env.EXPO_PUBLIC_API_URL ||
    'http://localhost:3001'
).replace(/\/+$/, '');

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';

const api: AxiosInstance = axios.create({
    baseURL: API_BASE_URL,
    timeout: 15000,
    headers: {
        'Content-Type': 'application/json',
    },
});

function isAuthPublicRequest(url?: string): boolean {
    if (!url) return false;
    return (
        url.includes('/auth/login') ||
        url.includes('/auth/register') ||
        url.includes('/auth/refresh')
    );
}

let refreshPromise: Promise<string | null> | null = null;

async function clearStoredSession(): Promise<void> {
    await Promise.all([
        Storage.deleteItemAsync(ACCESS_TOKEN_KEY),
        Storage.deleteItemAsync(REFRESH_TOKEN_KEY),
        Storage.deleteItemAsync('user'),
    ]);
    try {
        const { useAuthStore } = await import('../stores/authStore');
        useAuthStore.getState().clearAuth();
    } catch {
        // Le store n'est pas encore initialisé (ex. au tout premier chargement web).
    }
}

async function refreshAccessToken(): Promise<string | null> {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
        try {
            const refreshToken = await Storage.getItemAsync(REFRESH_TOKEN_KEY);
            if (!refreshToken) {
                await clearStoredSession();
                return null;
            }

            const response = await axios.post<RefreshApiResponse>(
                `${API_BASE_URL}/auth/refresh`,
                { refresh_token: refreshToken },
                { timeout: 15000, headers: { 'Content-Type': 'application/json' } }
            );

            const newAccessToken = response.data.access_token;
            if (!newAccessToken) {
                await clearStoredSession();
                return null;
            }

            await Storage.setItemAsync(ACCESS_TOKEN_KEY, newAccessToken);
            if (response.data.refresh_token) {
                await Storage.setItemAsync(REFRESH_TOKEN_KEY, response.data.refresh_token);
            }
            return newAccessToken;
        } catch {
            await clearStoredSession();
            return null;
        } finally {
            refreshPromise = null;
        }
    })();

    return refreshPromise;
}

// Request interceptor : ajoute le jeton d'accès quand il existe.
api.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
        try {
            const token = await Storage.getItemAsync(ACCESS_TOKEN_KEY);
            if (token && config.headers && !config.headers.Authorization) {
                config.headers.Authorization = `Bearer ${token}`;
            }
        } catch (error) {
            console.error('Impossible de lire le jeton depuis le stockage :', error);
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Response interceptor : renouvelle automatiquement le jeton expiré (401) une seule fois.
api.interceptors.response.use(
    (response) => response,
    async (error: AxiosError<ApiError>) => {
        const originalRequest = error.config as
            | (InternalAxiosRequestConfig & { _retry?: boolean })
            | undefined;

        if (
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !isAuthPublicRequest(originalRequest.url)
        ) {
            originalRequest._retry = true;
            const newAccessToken = await refreshAccessToken();

            if (newAccessToken) {
                originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
                return api(originalRequest);
            }
        }

        return Promise.reject(error);
    }
);

export default api;
