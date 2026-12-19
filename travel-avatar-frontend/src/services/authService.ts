import {
    ApiUser,
    AuthApiResponse,
    AuthResponse,
    LoginCredentials,
    MeApiResponse,
    MeResponse,
    RefreshApiResponse,
    RegisterData,
    UpdateMeData,
    User,
    UserStats,
} from '../types/auth';
import api from './api';

function mapUser(raw: ApiUser): User {
    return {
        id: String(raw.id),
        email: raw.email,
        name: raw.name,
        language: raw.language,
        avatar: raw.avatar,
        createdAt: raw.created_at ?? raw.createdAt,
    };
}

function mapAuthResponse(raw: AuthApiResponse): AuthResponse {
    return {
        user: mapUser(raw.user),
        tokens: {
            accessToken: raw.access_token,
            refreshToken: raw.refresh_token,
        },
    };
}

function mapStats(raw?: Partial<UserStats>): UserStats {
    return {
        trips: Number(raw?.trips ?? 0),
        favorites: Number(raw?.favorites ?? 0),
        itineraries: Number(raw?.itineraries ?? 0),
        landmarks_identified: Number(raw?.landmarks_identified ?? 0),
    };
}

function mapMeResponse(raw: MeApiResponse): MeResponse {
    if (raw.user) {
        return { user: mapUser(raw.user), stats: mapStats(raw.stats) };
    }
    // Tolérance : profil aplati { id, email, name, ..., stats: { ... } }
    const user = mapUser(raw as ApiUser);
    const statsSource = raw.stats ?? raw;
    return { user, stats: mapStats(statsSource) };
}

/**
 * Service d'authentification branché sur le backend FastAPI réel.
 * Contrat : /auth/register, /auth/login, /auth/refresh, /me.
 */
class AuthService {
    async login(credentials: LoginCredentials): Promise<AuthResponse> {
        const response = await api.post<AuthApiResponse>('/auth/login', {
            email: credentials.email.trim().toLowerCase(),
            password: credentials.password,
        });
        return mapAuthResponse(response.data);
    }

    async register(data: RegisterData): Promise<AuthResponse> {
        const response = await api.post<AuthApiResponse>('/auth/register', {
            name: data.name.trim(),
            email: data.email.trim().toLowerCase(),
            password: data.password,
        });
        return mapAuthResponse(response.data);
    }

    /** JWT sans état côté serveur : la déconnexion est locale (suppression des jetons). */
    async logout(): Promise<void> {
        // Rien à appeler côté backend pour l'instant.
    }

    async refreshToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
        const response = await api.post<RefreshApiResponse>('/auth/refresh', {
            refresh_token: refreshToken,
        });
        return {
            accessToken: response.data.access_token,
            refreshToken: response.data.refresh_token ?? refreshToken,
        };
    }

    /** GET /me : profil + statistiques réelles. */
    async getMe(): Promise<MeResponse> {
        const response = await api.get<MeApiResponse>('/me');
        return mapMeResponse(response.data);
    }

    /** Compatibilité avec l'ancien appel : renvoie seulement l'utilisateur. */
    async getCurrentUser(): Promise<User> {
        const { user } = await this.getMe();
        return user;
    }

    async updateMe(data: UpdateMeData): Promise<MeResponse> {
        const response = await api.patch<MeApiResponse>('/me', data);
        return mapMeResponse(response.data);
    }
}

export const authService = new AuthService();
export default authService;
