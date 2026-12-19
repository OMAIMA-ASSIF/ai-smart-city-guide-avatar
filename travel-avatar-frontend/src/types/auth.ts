// Types for authentication

export interface User {
    id: string;
    email: string;
    name: string;
    language?: string;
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

export interface UserStats {
    trips: number;
    favorites: number;
    itineraries: number;
    landmarks_identified: number;
}

export interface MeResponse {
    user: User;
    stats: UserStats;
}

export interface UpdateMeData {
    name?: string;
    language?: string;
}

export interface AuthState {
    user: User | null;
    accessToken: string | null;
    refreshToken: string | null;
    stats: UserStats | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    profileLoading: boolean;
    profileError: string | null;
    error: string | null;
}

export interface ApiError {
    message?: string;
    detail?: string | { loc?: unknown[]; msg?: string; type?: string }[];
    code?: string;
    status?: number;
}

/** Réponse brute de POST /auth/register et POST /auth/login (contrat backend, snake_case). */
export interface AuthApiResponse {
    user: ApiUser;
    access_token: string;
    refresh_token: string;
    token_type?: string;
}

/** Réponse brute de POST /auth/refresh. */
export interface RefreshApiResponse {
    access_token: string;
    refresh_token?: string;
    token_type?: string;
}

export interface ApiUser {
    id: string | number;
    email: string;
    name: string;
    language?: string;
    avatar?: string;
    created_at?: string;
    createdAt?: string;
}

export interface MeApiResponse {
    user?: ApiUser;
    stats?: Partial<UserStats>;
    // Tolérance si le backend renvoie un profil aplati : {...user, stats: {...}}
    id?: string | number;
    email?: string;
    name?: string;
    language?: string;
    created_at?: string;
    trips?: number;
    favorites?: number;
    itineraries?: number;
    landmarks_identified?: number;
}

/** Réponse interne de authService (tokens mappés en camelCase pour le store). */
export interface AuthResponse {
    user: User;
    tokens: AuthTokens;
}
