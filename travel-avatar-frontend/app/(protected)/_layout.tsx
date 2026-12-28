import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
    Bookmark,
    HelpCircle,
    Home,
    LogOut,
    Map,
    User,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Platform, Text, TouchableOpacity, View } from 'react-native';
import { useAlert } from '../../src/components/AlertProvider';
import { useAuth } from '../../src/hooks/useAuth';

const APP_LOGO = require('../../assets/images/icon.png');
import Animated, {
    Easing,
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useResponsive } from '../../src/hooks/useResponsive';
import { useAuthStore } from '../../src/stores/authStore';
import { useThemeColors, useThemeStore } from '../../src/stores/themeStore';

interface TabIconProps {
    focused: boolean;
    Icon: typeof Home;
    label: string;
}

function TabIcon({ focused, Icon, label }: TabIconProps) {
    const { colors, isDark } = useThemeColors();
    const width = useSharedValue(focused ? 115 : 48);
    const scale = useSharedValue(focused ? 1 : 0.92);
    const opacity = useSharedValue(focused ? 1 : 0);
    const bgProgress = useSharedValue(focused ? 1 : 0);

    useEffect(() => {
        width.value = withSpring(focused ? 115 : 48, { damping: 14, stiffness: 140 });
        scale.value = withSpring(focused ? 1 : 0.92, { damping: 12, stiffness: 160 });
        opacity.value = withTiming(focused ? 1 : 0, { duration: 250, easing: Easing.ease });
        bgProgress.value = withTiming(focused ? 1 : 0, { duration: 300 });
    }, [focused]);

    const containerStyle = useAnimatedStyle(() => ({
        width: width.value,
        transform: [{ scale: scale.value }],
        backgroundColor: interpolateColor(
            bgProgress.value,
            [0, 1],
            [isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(226, 232, 240, 0.6)', '#0ea5e9']
        ),
    }));

    const textStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
    }));

    return (
        <Animated.View
            style={[
                {
                    borderRadius: 24,
                    height: 48,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    ...(Platform.OS === 'web' && focused ? {
                        boxShadow: '0 4px 15px rgba(14, 165, 233, 0.4)',
                    } : {}),
                },
                containerStyle,
            ]}
        >
            <Icon
                size={20}
                color={focused ? '#ffffff' : colors.text.muted}
            />
            {focused && (
                <Animated.Text
                    style={[
                        {
                            color: '#ffffff',
                            fontSize: 13,
                            fontWeight: '600',
                            letterSpacing: 0.3,
                        },
                        textStyle,
                    ]}
                    numberOfLines={1}
                >
                    {label}
                </Animated.Text>
            )}
        </Animated.View>
    );
}

interface SidebarItemProps {
    Icon: typeof Home;
    label: string;
    isActive: boolean;
    href: string;
}

function SidebarItem({ Icon, label, isActive, href }: SidebarItemProps) {
    const router = useRouter();
    const { colors, isDark } = useThemeColors();

    return (
        <TouchableOpacity
            onPress={() => router.push(href as any)}
            className="flex-row items-center px-4 py-4 rounded-xl mb-2 group relative overflow-hidden"
            activeOpacity={0.7}
            style={[
                isActive ? {
                    backgroundColor: 'rgba(14, 165, 233, 0.1)',
                    borderWidth: 1,
                    borderColor: 'rgba(14, 165, 233, 0.2)',
                } : {
                    backgroundColor: 'transparent',
                    borderWidth: 1,
                    borderColor: 'transparent',
                },
                Platform.OS === 'web' ? {
                    transition: 'all 0.2s ease',
                    cursor: 'pointer',
                } as any : {},
            ]}
        >
            {isActive && (
                <View
                    className="absolute inset-0 opacity-20"
                    style={{ background: 'linear-gradient(90deg, rgba(14, 165, 233, 0.2) 0%, transparent 100%)' } as any}
                />
            )}

            <View
                className="w-10 h-10 rounded-xl items-center justify-center mr-3 transition-colors"
                style={{ backgroundColor: isActive ? 'rgba(14, 165, 233, 0.2)' : (isDark ? 'rgba(51, 65, 85, 0.3)' : 'rgba(226, 232, 240, 0.8)') }}
            >
                <Icon
                    size={20}
                    color={isActive ? '#38bdf8' : colors.text.muted}
                />
            </View>
            <Text
                className="text-sm font-semibold tracking-wide"
                style={{ color: isActive ? '#38bdf8' : colors.text.secondary }}
            >
                {label}
            </Text>
            {isActive && (
                <View
                    className="ml-auto w-1.5 h-6 rounded-full bg-sky-400 shadow-[0_0_10px_#38bdf8]"
                />
            )}
        </TouchableOpacity>
    );
}

interface DesktopSidebarProps {
    currentPath: string;
}

function DesktopSidebar({ currentPath }: DesktopSidebarProps) {
    const { t } = useTranslation();
    const { colors, isDark } = useThemeColors();
    const { logout } = useAuth();
    const alert = useAlert();
    const router = useRouter();

    const handleLogout = () => {
        alert.confirm(
            t('profile.logoutTitle'),
            t('profile.logoutConfirm'),
            async () => {
                await logout();
                router.replace('/(auth)/login');
            }
        );
    };

    const tabs = [
        { name: 'home', Icon: Home, label: t('nav.home'), href: '/(protected)/home' },
        { name: 'map', Icon: Map, label: t('nav.explore'), href: '/(protected)/map' },
        { name: 'saved', Icon: Bookmark, label: t('nav.saved'), href: '/(protected)/saved' },
        { name: 'profil', Icon: User, label: t('nav.profile'), href: '/(protected)/profil' },
    ];

    return (
        <View
            className="w-64 xl:w-72 shrink-0 px-5 py-7"
            style={[
                { backgroundColor: 'rgba(2, 6, 23, 0.95)' }, // Deep dark background
                Platform.OS === 'web' ? {
                    height: '100%',
                    zIndex: 40,
                    borderInlineEnd: '1px solid rgba(255,255,255,0.06)',
                    backdropFilter: 'blur(20px)',
                } as any : { borderRightWidth: 1, borderRightColor: colors.border.subtle },
            ]}
        >
            {/* Premium Logo */}
            <View className="flex-row items-center mb-12 px-2">
                <View
                    className="w-12 h-12 rounded-2xl items-center justify-center mr-3 relative overflow-hidden"
                    style={{
                        width: 48,
                        height: 48,
                        boxShadow: '0 8px 20px rgba(14, 165, 233, 0.25)',
                    } as any}
                >
                    <Image source={APP_LOGO} style={{ width: 48, height: 48 }} resizeMode="contain" />
                </View>
                <View>
                    <Text className="text-white text-lg font-bold tracking-tight">
                        {t('common.appName')}
                    </Text>
                    <Text className="text-slate-400 text-xs font-semibold tracking-wider uppercase">
                        AI Travel Companion
                    </Text>
                </View>
            </View>

            {/* Section Label */}
            <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.2em] px-4 mb-4">
                {t('nav.navigation')}
            </Text>

            {/* Nav Items */}
            <View className="flex-1">
                {tabs.map((tab) => (
                    <SidebarItem
                        key={tab.name}
                        Icon={tab.Icon}
                        label={tab.label}
                        isActive={currentPath.includes(tab.name)}
                        href={tab.href}
                    />
                ))}
            </View>

            {/* Divider */}
            <View className="h-px my-6 mx-2 bg-white/5" />

            {/* Help Section */}
            <TouchableOpacity
                className="flex-row items-center px-4 py-3.5 rounded-xl mb-2 hover:bg-white/5 transition-colors"
                activeOpacity={0.7}
            >
                <View
                    className="w-9 h-9 rounded-lg items-center justify-center mr-3 bg-slate-800/50"
                >
                    <HelpCircle size={18} color="#94a3b8" />
                </View>
                <Text className="text-slate-400 text-sm font-medium">{t('nav.help')}</Text>
            </TouchableOpacity>

            {/* Logout Button */}
            <TouchableOpacity
                onPress={handleLogout}
                className="flex-row items-center px-4 py-3 rounded-xl mb-3 hover:bg-red-500/10 transition-colors"
                activeOpacity={0.7}
                style={Platform.OS === 'web' ? { cursor: 'pointer' } as any : undefined}
            >
                <View
                    className="w-9 h-9 rounded-lg items-center justify-center mr-3"
                    style={{ backgroundColor: 'rgba(239, 68, 68, 0.14)' }}
                >
                    <LogOut size={18} color="#f87171" />
                </View>
                <Text style={{ color: '#f87171' }} className="text-sm font-semibold">
                    {t('profile.logout')}
                </Text>
            </TouchableOpacity>

            {/* Footer */}
            <View className="pt-5 px-2 mt-2 border-t border-white/5">
                <View className="flex-row items-center justify-between">
                    <Text className="text-slate-600 text-xs font-medium">v1.2.0 Beta</Text>
                    <View className="flex-row items-center bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                        <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5 shadow-[0_0_5px_#10b981]" />
                        <Text className="text-emerald-500 text-[10px] font-bold uppercase tracking-wide">{t('common.online')}</Text>
                    </View>
                </View>
            </View>
        </View>
    );
}

export default function ProtectedLayout() {
    const { t } = useTranslation();
    const { isAuthenticated, isLoading } = useAuthStore();
    const { isDesktop } = useResponsive();
    const pathname = usePathname();
    const { colors, isDark } = useThemeColors();
    const { initializeTheme } = useThemeStore();

    // Initialize theme on mount
    useEffect(() => {
        initializeTheme();
    }, []);

    if (isLoading) {
        return (
            <View className="flex-1 items-center justify-center" style={{ backgroundColor: '#020617' }}>
                <View className="absolute inset-0 overflow-hidden pointer-events-none">
                    <View className="absolute top-[30%] left-[30%] w-[500px] h-[500px] rounded-full opacity-10 bg-blue-600 blur-[100px]" />
                </View>
                <View
                    className="w-20 h-20 rounded-3xl items-center justify-center mb-6 relative overflow-hidden"
                    style={{
                        width: 80,
                        height: 80,
                        borderWidth: 1,
                        borderColor: 'rgba(255,255,255,0.08)'
                    } as any}
                >
                    <Image source={APP_LOGO} style={{ width: 80, height: 80 }} resizeMode="contain" />
                </View>
                <ActivityIndicator size="small" color="#38bdf8" className="mb-3" />
                <Text className="text-slate-400 text-sm font-medium tracking-widest uppercase">{t('common.loading')}</Text>
            </View>
        );
    }

    if (!isAuthenticated) {
        return <Redirect href="/(auth)/login" />;
    }

    if (isDesktop && Platform.OS === 'web') {
        return (
            <>
                <StatusBar style={isDark ? 'light' : 'dark'} />
                <View className="flex-1 flex-row" style={{ backgroundColor: '#020617', height: '100%' }}>
                    <DesktopSidebar currentPath={pathname} />
                    <View style={{ flex: 1, minWidth: 0, height: '100%' }}>
                        <Tabs
                            screenOptions={{
                                headerShown: false,
                                tabBarStyle: { display: 'none' },
                            }}
                        >
                            <Tabs.Screen name="home" options={{ title: t('nav.home') }} />
                            <Tabs.Screen name="map" options={{ title: t('nav.explore') }} />
                            <Tabs.Screen name="saved" options={{ title: t('nav.saved') }} />
                            <Tabs.Screen name="profil" options={{ title: t('nav.profile') }} />
                        </Tabs>
                    </View>
                </View>
            </>
        );
    }

    return (
        <>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            <Tabs
                screenOptions={{
                    headerShown: false,
                    tabBarStyle: {
                        backgroundColor: 'rgba(15, 23, 42, 0.85)',
                        borderTopWidth: 0,
                        borderRadius: 30,
                        marginHorizontal: 20,
                        marginBottom: Platform.OS === 'ios' ? 34 : 24,
                        height: 70,
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        elevation: 0,
                        shadowColor: '#0ea5e9',
                        shadowOffset: { width: 0, height: 10 },
                        shadowOpacity: 0.25,
                        shadowRadius: 25,
                        borderWidth: 1,
                        borderColor: 'rgba(255,255,255,0.08)',
                        paddingHorizontal: 12,
                        paddingTop: 12, // Vertically center the items
                        ...(Platform.OS === 'web' ? {
                            backdropFilter: 'blur(25px)',
                            WebkitBackdropFilter: 'blur(25px)',
                        } : {}),
                    },
                    tabBarShowLabel: false,
                    tabBarItemStyle: {
                        height: 48, // Match icon height
                        // justifyContent: 'center', // handled by parent padding
                    },
                }}
            >
                <Tabs.Screen
                    name="home"
                    options={{
                        title: t('nav.home'),
                        tabBarIcon: ({ focused }) => (
                            <TabIcon
                                focused={focused}
                                Icon={Home}
                                label={t('nav.home')}
                            />
                        ),
                    }}
                />
                <Tabs.Screen
                    name="map"
                    options={{
                        title: t('nav.explore'),
                        tabBarIcon: ({ focused }) => (
                            <TabIcon
                                focused={focused}
                                Icon={Map}
                                label={t('nav.explore')}
                            />
                        ),
                    }}
                />
                <Tabs.Screen
                    name="saved"
                    options={{
                        title: t('nav.saved'),
                        tabBarIcon: ({ focused }) => (
                            <TabIcon
                                focused={focused}
                                Icon={Bookmark}
                                label={t('nav.saved')}
                            />
                        ),
                    }}
                />
                <Tabs.Screen
                    name="profil"
                    options={{
                        title: t('nav.profile'),
                        tabBarIcon: ({ focused }) => (
                            <TabIcon
                                focused={focused}
                                Icon={User}
                                label={t('nav.profile')}
                            />
                        ),
                    }}
                />
            </Tabs>
        </>
    );
}
