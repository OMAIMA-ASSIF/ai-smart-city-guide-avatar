import { AxiosError } from 'axios';
import { ApiError } from '../types/auth';

/**
 * Error types for the application
 */
export enum ErrorType {
    NETWORK = 'NETWORK',
    UNAUTHORIZED = 'UNAUTHORIZED',
    VALIDATION = 'VALIDATION',
    NOT_FOUND = 'NOT_FOUND',
    SERVER = 'SERVER',
    UNKNOWN = 'UNKNOWN',
}

export interface AppError {
    type: ErrorType;
    message: string;
    originalError?: Error | AxiosError;
}

/**
 * Parse API errors into user-friendly messages
 */
export function parseApiError(error: unknown): AppError {
    // Handle Axios errors
    if (error instanceof AxiosError) {
        const axiosError = error as AxiosError<ApiError>;

        // Network error (no response)
        if (!axiosError.response) {
            return {
                type: ErrorType.NETWORK,
                message: 'Impossible de contacter le serveur. Vérifiez votre connexion internet.',
                originalError: axiosError,
            };
        }

        const status = axiosError.response.status;
        const data = axiosError.response.data;

        // Handle specific status codes
        switch (status) {
            case 400:
                return {
                    type: ErrorType.VALIDATION,
                    message: data?.message || 'Données invalides. Veuillez vérifier vos informations.',
                    originalError: axiosError,
                };
            case 401:
                return {
                    type: ErrorType.UNAUTHORIZED,
                    message: data?.message || 'Email ou mot de passe incorrect.',
                    originalError: axiosError,
                };
            case 403:
                return {
                    type: ErrorType.UNAUTHORIZED,
                    message: 'Vous n\'avez pas les permissions nécessaires.',
                    originalError: axiosError,
                };
            case 404:
                return {
                    type: ErrorType.NOT_FOUND,
                    message: data?.message || 'Ressource non trouvée.',
                    originalError: axiosError,
                };
            case 500:
            default:
                return {
                    type: ErrorType.SERVER,
                    message: 'Une erreur serveur est survenue. Veuillez réessayer plus tard.',
                    originalError: axiosError,
                };
        }
    }

    // Handle standard Error objects
    if (error instanceof Error) {
        return {
            type: ErrorType.UNKNOWN,
            message: error.message || 'Une erreur inattendue est survenue.',
            originalError: error,
        };
    }

    // Unknown error type
    return {
        type: ErrorType.UNKNOWN,
        message: 'Une erreur inattendue est survenue.',
    };
}

/**
 * Get user-friendly message based on error type
 */
export function getErrorMessage(error: AppError): string {
    return error.message;
}

/**
 * Check if error is a network error
 */
export function isNetworkError(error: AppError): boolean {
    return error.type === ErrorType.NETWORK;
}

/**
 * Check if error requires re-authentication
 */
export function requiresAuth(error: AppError): boolean {
    return error.type === ErrorType.UNAUTHORIZED;
}
