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
        stats,
        isAuthenticated,
        isLoading,
        profileLoading,
        profileError,
        error,
        login: storeLogin,
        register: storeRegister,
        logout: storeLogout,
        hydrateAuth,
        refreshProfile,
        clearError,
    } = useAuthStore();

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

    const logout = useCallback(async () => {
        await storeLogout();
    }, [storeLogout]);

    return {
        user,
        stats,
        isAuthenticated,
        isLoading,
        profileLoading,
        profileError,
        error,
        login,
        register,
        logout,
        hydrateAuth,
        refreshProfile,
        clearError,
    };
}

export default useAuth;
