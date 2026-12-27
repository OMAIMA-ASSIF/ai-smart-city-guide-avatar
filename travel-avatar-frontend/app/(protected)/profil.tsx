import { router } from 'expo-router';
import {
    Bell,
    Bookmark,
    CheckCircle,
    ChevronRight,
    CreditCard,
    Edit3,
    Globe,
    HelpCircle,
    LogOut,
    MapPin,
    MessageCircle,
    Moon,
    Plane,
    Shield,
    Sun,
    User,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useAlert } from '../../src/components/AlertProvider';
import { useAuth } from '../../src/hooks/useAuth';
import { useResponsive } from '../../src/hooks/useResponsive';
import { useHomeStore } from '../../src/stores/homeStore';
import { ThemeMode, useThemeColors, useThemeStore } from '../../src/stores/themeStore';
import type { Language } from '../../src/types/messages';

const LANGUAGE_OPTIONS: { code: Language; label: string }[] = [
    { code: 'fr', label: 'Français' },
    { code: 'en', label: 'English' },
    { code: 'ar', label: 'العربية' },
];

export default function ProfilScreen() {
    const { t } = useTranslation();
    const { user, stats, logout, refreshProfile, profileLoading, profileError } = useAuth();
    const alert = useAlert();
    const { isDesktop, isTablet } = useResponsive();
    const { mode, setMode } = useThemeStore();
    const { isDark } = useThemeColors();
    const language = useHomeStore((s) => s.language);
    const setLanguage = useHomeStore((s) => s.setLanguage);
    const [showThemeModal, setShowThemeModal] = useState(false);
    const [showLanguageModal, setShowLanguageModal] = useState(false);

    useEffect(() => {
        refreshProfile();
    }, [refreshProfile]);

    const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
        { value: 'light', label: t('profile.lightMode', 'Light'), icon: Sun },
        { value: 'dark', label: t('profile.darkMode', 'Dark'), icon: Moon },
        { value: 'system', label: t('profile.systemMode', 'System'), icon: Globe },
    ];

    const ACCOUNT_OPTIONS = [
        { Icon: User, title: t('profile.editProfile'), desc: t('profile.editProfileDesc'), color: '#0ea5e9' },
        { Icon: Shield, title: t('profile.security'), desc: t('profile.securityDesc'), color: '#8b5cf6' },
        { Icon: CreditCard, title: t('profile.payment'), desc: t('profile.paymentDesc'), color: '#10b981' },
    ];

    const activeLangLabel =
        LANGUAGE_OPTIONS.find((l) => l.code === language)?.label ?? t('profile.languageDesc');

    const PREFERENCE_OPTIONS = [
        { Icon: Bell, title: t('profile.notifications'), desc: t('profile.notificationsDesc'), color: '#f59e0b' },
        {
            Icon: Globe,
            title: t('profile.language'),
            desc: activeLangLabel,
            color: '#ec4899',
            onPress: () => setShowLanguageModal(true),
        },
    ];

    const SUPPORT_OPTIONS = [
        { Icon: HelpCircle, title: t('profile.help'), desc: t('profile.helpDesc'), color: '#3b82f6' },
        { Icon: MessageCircle, title: t('profile.contact'), desc: t('profile.contactDesc'), color: '#6366f1' },
    ];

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

    const OptionRow = ({
        item,
        isLast = false,
        onPress,
    }: {
        item: { Icon: typeof User; title: string; desc: string; color: string; onPress?: () => void };
        isLast?: boolean;
        onPress?: () => void;
    }) => (
        <TouchableOpacity
            onPress={onPress ?? item.onPress}
            className={`flex-row items-center p-4 transition-colors hover:bg-white/5 ${!isLast ? 'border-b' : ''}`}
            style={{ borderBottomColor: 'rgba(255, 255, 255, 0.05)' }}
            activeOpacity={0.7}
        >
            <View
                className="w-10 h-10 rounded-xl items-center justify-center shadow-sm"
                style={{ backgroundColor: `${item.color}15` }}
            >
                <item.Icon size={18} color={item.color} />
            </View>
            <View className="flex-1 ml-4">
                <Text className="font-medium text-slate-200 text-sm">{item.title}</Text>
                <Text className="text-slate-500 text-xs mt-0.5">{item.desc}</Text>
            </View>
            <ChevronRight size={16} color="#64748b" />
        </TouchableOpacity>
    );

    const ThemeSelector = () => (
        <TouchableOpacity
            onPress={() => setShowThemeModal(true)}
            className="flex-row items-center p-4 hover:bg-white/5"
            activeOpacity={0.7}
        >
            <View
                className="w-10 h-10 rounded-xl items-center justify-center shadow-sm"
                style={{ backgroundColor: 'rgba(6, 182, 212, 0.15)' }}
            >
                {isDark ? <Moon size={18} color="#06b6d4" /> : <Sun size={18} color="#06b6d4" />}
            </View>
            <View className="flex-1 ml-4">
                <Text className="font-medium text-slate-200 text-sm">{t('profile.appearance')}</Text>
                <Text className="text-slate-500 text-xs mt-0.5">
                    {mode === 'system' ? t('profile.systemMode', 'System') : mode === 'dark' ? t('profile.darkMode', 'Dark') : t('profile.lightMode', 'Light')}
                </Text>
            </View>
            <View className="flex-row items-center bg-slate-800/50 px-2.5 py-1 rounded-lg border border-white/5 mr-2">
                <Text className="text-xs text-slate-400 font-medium capitalize">{mode}</Text>
            </View>
            <ChevronRight size={16} color="#64748b" />
        </TouchableOpacity>
    );

    const ThemeModal = () => (
        showThemeModal && (
            <TouchableOpacity
                className="absolute inset-0 items-center justify-center z-50 bg-black/60 backdrop-blur-sm"
                activeOpacity={1}
                onPress={() => setShowThemeModal(false)}
            >
                <View
                    className="p-6 rounded-3xl mx-6 bg-slate-900 border border-white/10 shadow-2xl"
                    style={{ width: 320 }}
                    onStartShouldSetResponder={() => true}
                >
                    <Text className="text-lg font-bold mb-5 text-center text-white">
                        {t('profile.chooseTheme', 'Choose Theme')}
                    </Text>
                    {THEME_OPTIONS.map((option, i) => (
                        <TouchableOpacity
                            key={option.value}
                            onPress={() => {
                                setMode(option.value);
                                setShowThemeModal(false);
                            }}
                            className={`flex-row items-center py-3.5 px-4 rounded-xl ${i < THEME_OPTIONS.length - 1 ? 'mb-2' : ''}`}
                            style={{
                                backgroundColor: mode === option.value
                                    ? 'rgba(14, 165, 233, 0.15)'
                                    : 'rgba(30, 41, 59, 0.5)',
                                borderWidth: 1,
                                borderColor: mode === option.value ? '#0ea5e9' : 'rgba(255,255,255,0.05)',
                            }}
                            activeOpacity={0.7}
                        >
                            <option.icon size={18} color={mode === option.value ? '#38bdf8' : '#94a3b8'} />
                            <Text
                                className="flex-1 text-sm font-medium ml-3"
                                style={{ color: mode === option.value ? '#ffffff' : '#cbd5e1' }}
                            >
                                {option.label}
                            </Text>
                            {mode === option.value && (
                                <CheckCircle size={18} color="#38bdf8" />
                            )}
                        </TouchableOpacity>
                    ))}
                </View>
            </TouchableOpacity>
        )
    );

    const LanguagePickerModal = () =>
        showLanguageModal && (
            <TouchableOpacity
                className="absolute inset-0 items-center justify-center z-50 bg-black/60 backdrop-blur-sm"
                activeOpacity={1}
                onPress={() => setShowLanguageModal(false)}
            >
                <View
                    className="p-6 rounded-3xl mx-6 bg-slate-900 border border-white/10 shadow-2xl"
                    style={{ width: 320 }}
                    onStartShouldSetResponder={() => true}
                >
                    <Text className="text-lg font-bold mb-5 text-center text-white">
                        {t('home.chooseLanguage')}
                    </Text>
                    {LANGUAGE_OPTIONS.map((option, i) => (
                        <TouchableOpacity
                            key={option.code}
                            onPress={() => {
                                setLanguage(option.code);
                                setShowLanguageModal(false);
                            }}
                            className={`flex-row items-center py-3.5 px-4 rounded-xl ${i < LANGUAGE_OPTIONS.length - 1 ? 'mb-2' : ''}`}
                            style={{
                                backgroundColor:
                                    language === option.code
                                        ? 'rgba(14, 165, 233, 0.15)'
                                        : 'rgba(30, 41, 59, 0.5)',
                                borderWidth: 1,
                                borderColor:
                                    language === option.code
                                        ? '#0ea5e9'
                                        : 'rgba(255,255,255,0.05)',
                            }}
                            activeOpacity={0.7}
                        >
                            <Globe
                                size={18}
                                color={language === option.code ? '#38bdf8' : '#94a3b8'}
                            />
                            <Text
                                className="flex-1 text-sm font-medium ml-3"
                                style={{ color: language === option.code ? '#ffffff' : '#cbd5e1' }}
                            >
                                {option.label}
                            </Text>
                            {language === option.code && (
                                <CheckCircle size={18} color="#38bdf8" />
                            )}
                        </TouchableOpacity>
                    ))}
                </View>
            </TouchableOpacity>
        );

    const SectionCard = ({ title, options, showTheme = false }: { title: string; options: { Icon: typeof User; title: string; desc: string; color: string; onPress?: () => void }[]; showTheme?: boolean }) => (
        <View className="mb-8">
            <Text className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-3 ml-2">{title}</Text>
            <View
                className="rounded-3xl overflow-hidden bg-slate-900/40 border border-white/5 backdrop-blur-md"
            >
                {options.map((item, i) => (
                    <OptionRow key={i} item={item} isLast={!showTheme && i === options.length - 1} />
                ))}
                {showTheme && <ThemeSelector />}
            </View>
        </View>
    );

    const StatCard = ({ icon: IconComponent, value, label, color }: { icon: typeof Plane; value: string; label: string; color: string }) => (
        <View
            className="flex-1 items-center p-5 rounded-3xl mx-1.5 relative overflow-hidden group"
            style={{
                backgroundColor: 'rgba(30, 41, 59, 0.3)',
                borderWidth: 1,
                borderColor: 'rgba(255, 255, 255, 0.05)',
            }}
        >
            <View
                className="absolute inset-0 opacity-20"
                style={{ background: `radial-gradient(circle at center, ${color}40 0%, transparent 70%)` } as any}
            />
            <View className="w-10 h-10 rounded-2xl items-center justify-center mb-2" style={{ backgroundColor: `${color}15` }}>
                <IconComponent size={20} color={color} />
            </View>
            <Text className="text-2xl font-bold text-white mt-1">{value}</Text>
            <Text className="text-slate-400 text-xs font-medium uppercase tracking-wide mt-1 text-center">{label}</Text>
        </View>
    );

    const formatStat = (value: number | undefined): string => {
        if (typeof value === 'number') return String(value);
        return profileLoading ? '…' : '—';
    };

    const ProfileStats = () => (
        <>
            <View className="flex-row mb-4 -mx-1.5">
                <StatCard
                    icon={Plane}
                    value={formatStat(stats?.itineraries)}
                    label={t('profile.itineraries')}
                    color="#0ea5e9"
                />
                <StatCard
                    icon={MapPin}
                    value={formatStat(stats?.landmarks_identified)}
                    label={t('profile.landmarksIdentified')}
                    color="#8b5cf6"
                />
                <StatCard
                    icon={Bookmark}
                    value={formatStat(stats?.favorites)}
                    label={t('profile.favorites')}
                    color="#f59e0b"
                />
            </View>
            {profileError && !stats && (
                <TouchableOpacity
                    onPress={() => refreshProfile()}
                    className="mb-8 mx-1.5 rounded-2xl p-4 flex-row items-center justify-center bg-slate-900/40 border border-white/5"
                    activeOpacity={0.7}
                >
                    <Text className="text-slate-400 text-xs mr-2">{t('profile.statsUnavailable')}</Text>
                    <Text className="text-sky-400 text-xs font-bold uppercase tracking-wide">
                        {t('common.retry')}
                    </Text>
                </TouchableOpacity>
            )}
        </>
    );

    const ProfileHeader = ({ large = false }: { large?: boolean }) => (
        <View
            className={`rounded-[2rem] p-6 mb-8 relative overflow-hidden border border-white/10 ${large ? 'flex-row' : ''}`}
        >
            <View className="absolute inset-0 bg-slate-900/60 backdrop-blur-xl" />
            <View className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -mr-16 -mt-16" />

            <View className={`relative z-10 flex-row items-center ${large ? '' : ''}`}>
                <View className="relative">
                    <View
                        className={`${large ? 'w-24 h-24' : 'w-20 h-20'} rounded-3xl items-center justify-center ${large ? 'mr-6' : 'mr-5'} shadow-2xl`}
                        style={{
                            background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
                            boxShadow: '0 10px 30px -10px rgba(37, 99, 235, 0.5)'
                        } as any}
                    >
                        <Text className={`text-white ${large ? 'text-4xl' : 'text-3xl'} font-bold`}>
                            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                        </Text>
                    </View>
                    <View className="absolute -bottom-2 -right-2 bg-slate-900 rounded-full p-1 border border-white/10">
                        <View className="bg-emerald-500 rounded-full p-1.5">
                            <CheckCircle size={10} color="white" />
                        </View>
                    </View>
                </View>

                <View className={large ? 'flex-1' : ''}>
                    <Text className={`text-white ${large ? 'text-3xl' : 'text-2xl'} font-bold tracking-tight`}>
                        {user?.name || t('common.user')}
                    </Text>
                    <Text className={`text-slate-400 ${large ? 'mt-1 text-base' : 'mt-0.5 text-sm'} font-medium`}>
                        {user?.email || ''}
                    </Text>
                    {user?.language && (
                        <View className="flex-row items-center mt-3">
                            <View className="bg-sky-500/10 px-3 py-1 rounded-full border border-sky-500/20">
                                <Text className="text-sky-400 text-xs font-semibold uppercase tracking-wide">
                                    {user.language}
                                </Text>
                            </View>
                        </View>
                    )}
                </View>
            </View>
        </View>
    );

    const MainContent = (
        <>
            <ProfileStats />

            <SectionCard title={t('profile.account')} options={ACCOUNT_OPTIONS} />
            <SectionCard title={t('profile.preferences')} options={PREFERENCE_OPTIONS} showTheme />
            <SectionCard title={t('profile.support')} options={SUPPORT_OPTIONS} />

            <TouchableOpacity
                onPress={handleLogout}
                className="rounded-2xl p-4 flex-row items-center justify-center mb-8 bg-red-500/5 hover:bg-red-500/10 border border-red-500/10 active:scale-95 transition-all"
                activeOpacity={0.7}
            >
                <LogOut size={18} color="#ef4444" />
                <Text className="text-red-400 font-bold text-sm ml-2.5 uppercase tracking-wide">{t('profile.logout')}</Text>
            </TouchableOpacity>

            <View className="items-center mb-10">
                <Text className="text-slate-600 text-[10px] font-medium tracking-widest uppercase">Travel Guide v1.0.0 • Made with ❤️</Text>
            </View>
        </>
    );

    if (isDesktop) {
        return (
            <View className="flex-1 overflow-hidden" style={{ backgroundColor: '#020617' }}>
                <View className="absolute inset-0 pointer-events-none">
                    <View className="absolute top-[-10%] right-[-5%] w-[800px] h-[800px] rounded-full opacity-10 bg-purple-600 blur-[120px]" />
                    <View className="absolute bottom-[0%] left-[10%] w-[600px] h-[600px] rounded-full opacity-5 bg-blue-600 blur-[100px]" />
                </View>

                <ScrollView
                    contentContainerStyle={{ paddingVertical: 40 }}
                    style={{ marginLeft: 240 }}
                >
                    <View style={{ maxWidth: 1000, paddingHorizontal: 60, alignSelf: 'center', width: '100%' }}>
                        <View className="flex-row items-center justify-between mb-10">
                            <View>
                                <Text className="text-4xl font-bold text-white tracking-tight">{t('profile.myProfile')}</Text>
                                <Text className="text-slate-400 text-base mt-2 font-medium">{t('profile.subtitle')}</Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => refreshProfile()}
                                className="flex-row items-center px-5 py-3 rounded-xl bg-blue-600 shadow-lg shadow-blue-600/20 hover:bg-blue-500 transition-colors"
                            >
                                <Edit3 size={18} color="white" />
                                <Text className="text-white font-bold ml-2.5 text-sm">{t('common.edit')}</Text>
                            </TouchableOpacity>
                        </View>

                        <ProfileHeader large />

                        <View className="flex-row items-start">
                            <View className="flex-1 pr-8">
                                <ProfileStats />
                                <SectionCard title={t('profile.account')} options={ACCOUNT_OPTIONS} />
                                <SectionCard title={t('profile.preferences')} options={PREFERENCE_OPTIONS} showTheme />
                            </View>

                            <View className="w-80 pl-8 border-l border-white/5 pt-2">
                                <SectionCard title={t('profile.support')} options={SUPPORT_OPTIONS} />

                                <TouchableOpacity
                                    onPress={handleLogout}
                                    className="rounded-2xl p-4 flex-row items-center justify-center bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 transition-colors"
                                >
                                    <LogOut size={18} color="#ef4444" />
                                    <Text className="text-red-400 font-bold ml-2">{t('profile.logout')}</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </ScrollView>
                <ThemeModal />
                <LanguagePickerModal />
            </View>
        );
    }

    return (
        <View className="flex-1 bg-slate-950">
            <View className="absolute inset-0 pointer-events-none">
                <View className="absolute top-[-10%] right-[-5%] w-[400px] h-[400px] rounded-full opacity-10 bg-purple-600 blur-[80px]" />
                <View className="absolute bottom-[10%] left-[-10%] w-[300px] h-[300px] rounded-full opacity-5 bg-blue-600 blur-[80px]" />
            </View>

            <ScrollView
                contentContainerStyle={{
                    paddingBottom: 130,
                    paddingHorizontal: isTablet ? 40 : 24,
                    paddingTop: isTablet ? 40 : 60,
                }}
            >
                <View style={isTablet ? { maxWidth: 600, alignSelf: 'center', width: '100%' } : undefined}>
                    <View className="flex-row items-center justify-between mb-8">
                        <Text className="text-3xl font-bold text-white tracking-tight">{t('profile.myProfile')}</Text>
                        <TouchableOpacity
                            onPress={() => refreshProfile()}
                            className="w-10 h-10 rounded-xl bg-slate-900/50 items-center justify-center border border-white/10"
                        >
                            <Edit3 size={20} color="#38bdf8" />
                        </TouchableOpacity>
                    </View>

                    <ProfileHeader />
                    {MainContent}
                </View>
            </ScrollView>
            <ThemeModal />
            <LanguagePickerModal />
        </View>
    );
}
