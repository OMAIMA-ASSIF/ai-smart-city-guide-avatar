import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native'; // Added Text

const APP_LOGO = require('../assets/images/icon.png');
import { AlertProvider } from '../src/components/AlertProvider';
import '../src/i18n/i18n'; // Initialize i18n
import { useAuthStore } from '../src/stores/authStore';
import './globals.css';

/**
 * Root Layout
 * Handles auth hydration and navigation based on auth state
 */
export default function RootLayout() {
  const { isAuthenticated, isLoading, hydrateAuth } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();

  // Hydrate auth state on app start
  useEffect(() => {
    hydrateAuth();
  }, []);

  // Handle navigation based on auth state
  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inProtectedGroup = segments[0] === '(protected)';

    if (!isAuthenticated && inProtectedGroup) {
      // Redirect to login if not authenticated and trying to access protected routes
      router.replace('/(auth)/login');
    } else if (isAuthenticated && inAuthGroup) {
      // Redirect to home if authenticated and on auth screens
      router.replace('/(protected)/home');
    }
  }, [isAuthenticated, isLoading, segments]);

  // Show loading screen while hydrating
  if (isLoading) {
    return (
      <AlertProvider>
        <View className="flex-1 items-center justify-center" style={{ backgroundColor: '#020617' }}>
          <View className="absolute inset-0 overflow-hidden pointer-events-none">
            <View className="absolute top-[30%] left-[30%] w-[500px] h-[500px] rounded-full opacity-10 bg-blue-600 blur-[100px]" />
          </View>
          <View
            className="w-24 h-24 rounded-3xl items-center justify-center mb-5 relative overflow-hidden"
            style={{
              width: 96,
              height: 96,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.08)',
              boxShadow: '0 0 40px rgba(14, 165, 233, 0.2)',
            } as any}
          >
            <Image source={APP_LOGO} style={{ width: 96, height: 96 }} resizeMode="contain" />
          </View>
          <Text className="text-white text-xl font-bold tracking-tight mb-4">Rihla</Text>
          <ActivityIndicator size="small" color="#38bdf8" className="mb-3" />
          <Text className="text-slate-400 text-xs font-bold tracking-[0.3em] uppercase opacity-70">
            Loading Experience
          </Text>
        </View>
      </AlertProvider>
    );
  }

  return (
    <AlertProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(protected)" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack>
    </AlertProvider>
  );
}
