import {
    AuthResponse,
    LoginCredentials,
    RegisterData,
    User
} from '../types/auth';
import { mockGetCurrentUser, mockLogin, mockLogout, mockRefreshToken, mockRegister } from './mockBackend';

// Set to false to use real API (update api.ts with real endpoints)
const USE_MOCK = true;

/**
 * Authentication Service
 * Uses mock backend for testing, switch USE_MOCK to false for real API
 */
class AuthService {
    /**
     * Login with email and password
     */
    async login(credentials: LoginCredentials): Promise<AuthResponse> {
        if (USE_MOCK) {
            return mockLogin(credentials);
        }
        // Real API call would go here
        const api = (await import('./api')).default;
        const response = await api.post<AuthResponse>('/auth/login', credentials);
        return response.data;
    }

    /**
     * Register a new user
     */
    async register(data: RegisterData): Promise<AuthResponse> {
        if (USE_MOCK) {
            return mockRegister(data);
        }
        const api = (await import('./api')).default;
        const response = await api.post<AuthResponse>('/auth/register', data);
        return response.data;
    }

    /**
     * Logout user
     */
    async logout(): Promise<void> {
        if (USE_MOCK) {
            return mockLogout();
        }
        const api = (await import('./api')).default;
        await api.post('/auth/logout');
    }

    /**
     * Refresh access token
     */
    async refreshToken(refreshToken: string): Promise<{ accessToken: string }> {
        if (USE_MOCK) {
            return mockRefreshToken();
        }
        const api = (await import('./api')).default;
        const response = await api.post<{ accessToken: string }>('/auth/refresh', {
            refreshToken,
        });
        return response.data;
    }

    /**
     * Get current user profile
     */
    async getCurrentUser(email?: string): Promise<User> {
        if (USE_MOCK && email) {
            return mockGetCurrentUser(email);
        }
        const api = (await import('./api')).default;
        const response = await api.get<User>('/auth/me');
        return response.data;
    }
}

export const authService = new AuthService();
export default authService;

