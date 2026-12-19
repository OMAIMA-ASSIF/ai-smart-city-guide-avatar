import { AxiosError, isAxiosError } from 'axios';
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

export type AppErrorCode =
    | 'network'
    | 'invalidCredentials'
    | 'unauthorized'
    | 'emailTaken'
    | 'validation'
    | 'notFound'
    | 'rateLimited'
    | 'server'
    | 'unknown';

export interface AppError {
    type: ErrorType;
    code: AppErrorCode;
    message: string;
    status?: number;
    originalError?: Error | AxiosError;
}

function extractBackendMessage(data: ApiError | undefined): string | undefined {
    if (!data) return undefined;
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail)) {
        const first = data.detail[0];
        if (first?.msg) return first.msg;
    }
    if (typeof data.message === 'string') return data.message;
    return undefined;
}

/**
 * Parse API errors into user-friendly messages + a stable code used for i18n.
 */
export function parseApiError(error: unknown): AppError {
    if (isAxiosError(error)) {
        const axiosError = error as AxiosError<ApiError>;

        if (!axiosError.response) {
            return {
                type: ErrorType.NETWORK,
                code: 'network',
                message: 'Impossible de contacter le serveur. Vérifiez votre connexion internet.',
                originalError: axiosError,
            };
        }

        const status = axiosError.response.status;
        const backendMessage = extractBackendMessage(axiosError.response.data);

        switch (status) {
            case 400:
            case 422:
                return {
                    type: ErrorType.VALIDATION,
                    code: 'validation',
                    status,
                    message:
                        backendMessage ||
                        'Données invalides. Veuillez vérifier vos informations.',
                    originalError: axiosError,
                };
            case 401:
                return {
                    type: ErrorType.UNAUTHORIZED,
                    code: 'invalidCredentials',
                    status,
                    message: backendMessage || 'Email ou mot de passe incorrect.',
                    originalError: axiosError,
                };
            case 403:
                return {
                    type: ErrorType.UNAUTHORIZED,
                    code: 'unauthorized',
                    status,
                    message: backendMessage || "Vous n'avez pas les permissions nécessaires.",
                    originalError: axiosError,
                };
            case 404:
                return {
                    type: ErrorType.NOT_FOUND,
                    code: 'notFound',
                    status,
                    message: backendMessage || 'Ressource non trouvée.',
                    originalError: axiosError,
                };
            case 409:
                return {
                    type: ErrorType.VALIDATION,
                    code: 'emailTaken',
                    status,
                    message: backendMessage || 'Cet email est déjà utilisé.',
                    originalError: axiosError,
                };
            case 429:
                return {
                    type: ErrorType.VALIDATION,
                    code: 'rateLimited',
                    status,
                    message: backendMessage || 'Trop de tentatives. Veuillez réessayer plus tard.',
                    originalError: axiosError,
                };
            case 500:
            default:
                return {
                    type: ErrorType.SERVER,
                    code: 'server',
                    status,
                    message:
                        backendMessage ||
                        'Une erreur serveur est survenue. Veuillez réessayer plus tard.',
                    originalError: axiosError,
                };
        }
    }

    if (error instanceof Error) {
        return {
            type: ErrorType.UNKNOWN,
            code: 'unknown',
            message: error.message || 'Une erreur inattendue est survenue.',
            originalError: error,
        };
    }

    return {
        type: ErrorType.UNKNOWN,
        code: 'unknown',
        message: 'Une erreur inattendue est survenue.',
    };
}

export function getErrorMessage(error: AppError): string {
    return error.message;
}

export function isNetworkError(error: AppError): boolean {
    return error.type === ErrorType.NETWORK;
}

export function requiresAuth(error: AppError): boolean {
    return error.type === ErrorType.UNAUTHORIZED;
}
