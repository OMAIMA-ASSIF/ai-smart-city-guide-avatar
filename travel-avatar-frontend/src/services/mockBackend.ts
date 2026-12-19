import { AuthResponse, LoginCredentials, RegisterData, User } from '../types/auth';

/**
 * Mock Backend Service
 * Simulates API responses for testing authentication flow
 */

// Mock user database
const mockUsers: Map<string, { user: User; password: string }> = new Map();

// Add default test user
mockUsers.set('test@example.com', {
    user: {
        id: '1',
        email: 'test@example.com',
        name: 'Test User',
        createdAt: new Date().toISOString(),
    },
    password: 'password123',
});

/**
 * Generate a mock JWT token
 */
function generateMockToken(): string {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(
        JSON.stringify({
            sub: Math.random().toString(36).substring(7),
            iat: Date.now(),
            exp: Date.now() + 3600000, // 1 hour
        })
    );
    const signature = btoa(Math.random().toString(36).substring(7));
    return `${header}.${payload}.${signature}`;
}

/**
 * Simulate network delay
 */
function delay(ms: number = 800): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Mock Login
 */
export async function mockLogin(credentials: LoginCredentials): Promise<AuthResponse> {
    await delay();

    const { email, password } = credentials;

    // Check if user exists
    const userData = mockUsers.get(email.toLowerCase());

    if (!userData) {
        throw {
            response: {
                status: 401,
                data: { message: 'Email ou mot de passe incorrect.' },
            },
        };
    }

    // Check password
    if (userData.password !== password) {
        throw {
            response: {
                status: 401,
                data: { message: 'Email ou mot de passe incorrect.' },
            },
        };
    }

    // Return successful auth response
    return {
        user: userData.user,
        tokens: {
            accessToken: generateMockToken(),
            refreshToken: generateMockToken(),
        },
    };
}

/**
 * Mock Register
 */
export async function mockRegister(data: RegisterData): Promise<AuthResponse> {
    await delay();

    const { email, password, name } = data;

    // Check if email already exists
    if (mockUsers.has(email.toLowerCase())) {
        throw {
            response: {
                status: 400,
                data: { message: 'Cet email est déjà utilisé.' },
            },
        };
    }

    // Create new user
    const newUser: User = {
        id: Math.random().toString(36).substring(7),
        email: email.toLowerCase(),
        name,
        createdAt: new Date().toISOString(),
    };

    // Save to mock database
    mockUsers.set(email.toLowerCase(), {
        user: newUser,
        password,
    });

    console.log('[Mock Backend] User registered:', email);

    // Return successful auth response
    return {
        user: newUser,
        tokens: {
            accessToken: generateMockToken(),
            refreshToken: generateMockToken(),
        },
    };
}

/**
 * Mock Logout
 */
export async function mockLogout(): Promise<void> {
    await delay(300);
    console.log('[Mock Backend] User logged out');
}

/**
 * Mock Refresh Token
 */
export async function mockRefreshToken(): Promise<{ accessToken: string }> {
    await delay(300);
    return {
        accessToken: generateMockToken(),
    };
}

/**
 * Mock Get Current User
 */
export async function mockGetCurrentUser(email: string): Promise<User> {
    await delay(300);

    const userData = mockUsers.get(email.toLowerCase());
    if (!userData) {
        throw {
            response: {
                status: 404,
                data: { message: 'Utilisateur non trouvé.' },
            },
        };
    }

    return userData.user;
}

// Export mock service object for easy replacement
export const mockAuthService = {
    login: mockLogin,
    register: mockRegister,
    logout: mockLogout,
    refreshToken: mockRefreshToken,
    getCurrentUser: mockGetCurrentUser,
};

export default mockAuthService;
