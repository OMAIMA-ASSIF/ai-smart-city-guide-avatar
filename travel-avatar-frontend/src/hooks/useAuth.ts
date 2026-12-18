import { useCallback } from 'react';
import { useAuthStore } from '../stores/authStore';
import { LoginCredentials, RegisterData } from '../types/auth';
import { AppError } from '../utils/errorHandler';

/**
 * useAuth Hook
 * Provides a clean interface for authentication operations
 */
export function useAuth() {
    const {
        user,
        isAuthenticated,
        isLoading,
        error,
        login: storeLogin,
        register: storeRegister,
        logout: storeLogout,
        hydrateAuth,
        clearError,
    } = useAuthStore();

    /**
     * Login with email and password
     */
    const login = useCallback(
        async (credentials: LoginCredentials): Promise<{ success: boolean; error?: AppError }> => {
            try {
                await storeLogin(credentials);
                return { success: true };
            } catch (error) {
                return { success: false, error: error as AppError };
            }
        },
        [storeLogin]
    );

    /**
     * Register new user
     */
    const register = useCallback(
        async (data: RegisterData): Promise<{ success: boolean; error?: AppError }> => {
            try {
                await storeRegister(data);
                return { success: true };
            } catch (error) {
                return { success: false, error: error as AppError };
            }
        },
        [storeRegister]
    );

    /**
     * Logout current user
     */
    const logout = useCallback(async () => {
        await storeLogout();
    }, [storeLogout]);

    return {
        // State
        user,
        isAuthenticated,
        isLoading,
        error,

        // Actions
        login,
        register,
        logout,
        hydrateAuth,
        clearError,
    };
}

export default useAuth;
