import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

/**
 * Auth Layout
 * Layout for unauthenticated screens (login, register)
 */
export default function AuthLayout() {
    return (
        <>
            <StatusBar style="light" />
            <Stack
                screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: '#0f172a' },
                    animation: 'slide_from_right',
                }}
            >
                <Stack.Screen name="login" />
                <Stack.Screen name="register" />
            </Stack>
        </>
    );
}
