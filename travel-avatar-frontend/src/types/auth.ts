// Types for authentication

export interface User {
    id: string;
    email: string;
    name: string;
    avatar?: string;
    createdAt?: string;
}

export interface AuthTokens {
    accessToken: string;
    refreshToken: string;
}

export interface LoginCredentials {
    email: string;
    password: string;
}

export interface RegisterData {
    email: string;
    password: string;
    name: string;
}

export interface AuthState {
    user: User | null;
    accessToken: string | null;
    refreshToken: string | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    error: string | null;
}

export interface ApiError {
    message: string;
    code?: string;
    status?: number;
}

export interface AuthResponse {
    user: User;
    tokens: AuthTokens;
}
