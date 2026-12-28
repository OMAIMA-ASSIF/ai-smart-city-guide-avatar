import { useRouter } from 'expo-router';
import {
    Bookmark,
    Calendar,
    ChevronRight,
    Clock,
    MapPin,
    RefreshCw,
    Route,
    Save,
    Trash2,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    RefreshControl,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useAlert } from '../../src/components/AlertProvider';
import { useAuth } from '../../src/hooks/useAuth';
import { useResponsive } from '../../src/hooks/useResponsive';
import { userApi, type SavedItinerary } from '../../src/services/userApi';
import { useGuideStore } from '../../src/stores/guideStore';
import type { Preferences } from '../../src/types/messages';
import { AppError, parseApiError } from '../../src/utils/errorHandler';
import { formatCityLabel } from '../../src/utils/mapGeometry';

function summarize(itinerary: SavedItinerary['itinerary']) {
    const days = itinerary?.summary?.days ?? itinerary?.days?.length ?? 0;
    const steps = (itinerary?.days ?? []).reduce(
        (total, day) => total + (day.steps?.length ?? 0),
        0
    );
    const cities = Array.from(
        new Set((itinerary?.days ?? []).map((day) => day.city_id).filter(Boolean))
    )
        .map((cityId) => formatCityLabel(cityId))
        .join(', ');
    const visitMinutes = itinerary?.summary?.total_visit_min ?? 0;
    return { days, steps, cities, visitMinutes };
}

export default function SavedScreen() {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const alert = useAlert();
    const { isDesktop, isTablet } = useResponsive();
    const { refreshProfile } = useAuth();

    const currentItinerary = useGuideStore((s) => s.itinerary);
    const currentPreferences = useGuideStore((s) => s.preferences);
    const setItinerary = useGuideStore((s) => s.setItinerary);
    const setPreferences = useGuideStore((s) => s.setPreferences);

    const [items, setItems] = useState<SavedItinerary[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<AppError | null>(null);
    const [title, setTitle] = useState('');
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);

    const load = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
        if (mode === 'initial') setLoading(true);
        else setRefreshing(true);
        setError(null);
        try {
            setItems(await userApi.listItineraries());
        } catch (err) {
            setError(parseApiError(err));
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        void load('initial');
    }, [load]);

    useEffect(() => {
        if (!currentItinerary) return;
        const { days, cities } = summarize(currentItinerary);
        const base = t('saved.defaultTitle', 'Itinerary {{count}} day(s)').replace(
            '{{count}}',
            String(days)
        );
        setTitle(cities ? `${base} - ${cities}` : base);
    }, [currentItinerary, t]);

    const translateError = (appError: AppError): string =>
        t(`auth.errors.${appError.code}`, appError.message);

    const handleSaveCurrent = async () => {
        if (!currentItinerary || saving) return;
        setSaving(true);
        try {
            const fallbackTitle = t('saved.defaultTitle', 'Itinerary {{count}} day(s)').replace(
                '{{count}}',
                String(summarize(currentItinerary).days)
            );
            const saved = await userApi.saveItinerary({
                title: title.trim() || fallbackTitle,
                preferences: currentPreferences ?? ({} as Preferences),
                itinerary: currentItinerary,
            });
            setItems((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
            await refreshProfile();
            alert.success(
                t('saved.saveSuccessTitle', 'Itinerary saved'),
                t(
                    'saved.saveSuccessMessage',
                    'Your itinerary is now available in your saved trips.'
                )
            );
        } catch (err) {
            const appError = parseApiError(err);
            alert.error(t('saved.errorTitle', 'Error'), translateError(appError));
        } finally {
            setSaving(false);
        }
    };

    const handleOpen = (item: SavedItinerary) => {
        const preferences =
            item.preferences && Object.keys(item.preferences).length > 0
                ? item.preferences
                : null;
        setPreferences(preferences);
        setItinerary(item.itinerary, 'rest');
        router.push('/(protected)/map');
    };

    const confirmDelete = (item: SavedItinerary) => {
        alert.confirm(
            t('saved.deleteTitle', 'Delete itinerary'),
            t('saved.deleteConfirm', 'Delete "{{title}}"? This cannot be undone.').replace(
                '{{title}}',
                item.title
            ),
            async () => {
                setDeletingId(item.id);
                try {
                    await userApi.deleteItinerary(item.id);
                    setItems((previous) => previous.filter((entry) => entry.id !== item.id));
                    await refreshProfile();
                } catch (err) {
                    const appError = parseApiError(err);
                    alert.error(t('saved.errorTitle', 'Error'), translateError(appError));
                } finally {
                    setDeletingId(null);
                }
            }
        );
    };

    const renderHeader = () => (
        <View className="flex-row items-start justify-between mb-8">
            <View className="flex-1 pr-4">
                <View className="flex-row items-center">
                    <View
                        className="w-11 h-11 rounded-2xl items-center justify-center mr-3"
                        style={{ backgroundColor: 'rgba(14, 165, 233, 0.15)' }}
                    >
                        <Bookmark size={22} color="#38bdf8" />
                    </View>
                    <View className="flex-1">
                        <Text className="text-white text-2xl md:text-4xl font-bold tracking-tight">
                            {t('saved.title', 'Saved itineraries')}
                        </Text>
                        <Text className="text-slate-400 text-sm mt-1">
                            {t('saved.subtitle', 'Find and reopen your planned trips')}
                        </Text>
                    </View>
                </View>
            </View>
            <TouchableOpacity
                onPress={() => void load('refresh')}
                disabled={refreshing}
                className="w-11 h-11 rounded-xl items-center justify-center border border-white/10 bg-slate-900/50"
                activeOpacity={0.75}
                accessibilityLabel={t('saved.refresh', 'Refresh')}
            >
                {refreshing ? (
                    <ActivityIndicator size="small" color="#38bdf8" />
                ) : (
                    <RefreshCw size={18} color="#38bdf8" />
                )}
            </TouchableOpacity>
        </View>
    );

    const renderSaveCurrent = () => {
        if (!currentItinerary) return null;
        return (
            <View
                className="rounded-3xl p-5 mb-8 border border-sky-500/20"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)' }}
            >
                <View className="flex-row items-center mb-2">
                    <Save size={18} color="#38bdf8" />
                    <Text className="text-white font-bold text-base ml-2">
                        {t('saved.saveCurrent', 'Save current itinerary')}
                    </Text>
                </View>
                <Text className="text-slate-400 text-xs mb-4 leading-5">
                    {t('saved.saveCurrentHint', 'Save the itinerary currently open in your guide.')}
                </Text>
                <TextInput
                    value={title}
                    onChangeText={setTitle}
                    placeholder={t('saved.titlePlaceholder', 'Itinerary title')}
                    placeholderTextColor="#64748b"
                    maxLength={200}
                    className="rounded-xl px-4 py-3 text-white text-sm mb-3 border border-white/10"
                    style={{ backgroundColor: 'rgba(2, 6, 23, 0.55)' }}
                />
                <TouchableOpacity
                    onPress={() => void handleSaveCurrent()}
                    disabled={saving}
                    activeOpacity={0.85}
                    className="rounded-xl py-3 px-4 flex-row items-center justify-center"
                    style={{ backgroundColor: saving ? 'rgba(14, 165, 233, 0.45)' : '#0ea5e9' }}
                >
                    {saving ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                        <Save size={16} color="#ffffff" />
                    )}
                    <Text className="text-white font-bold text-sm ml-2">
                        {saving ? t('saved.saving', 'Saving...') : t('saved.save', 'Save')}
                    </Text>
                </TouchableOpacity>
            </View>
        );
    };

    const renderError = () => {
        if (!error) return null;
        return (
            <View
                className="rounded-2xl p-4 mb-6 border border-red-500/25 flex-row items-center justify-between"
                style={{ backgroundColor: 'rgba(239, 68, 68, 0.08)' }}
            >
                <View className="flex-1 mr-3">
                    <Text className="text-red-300 font-semibold text-sm">
                        {t('saved.loadError', 'Unable to load saved itineraries.')}
                    </Text>
                    <Text className="text-red-200/70 text-xs mt-1">{translateError(error)}</Text>
                </View>
                <TouchableOpacity
                    onPress={() => void load('initial')}
                    className="px-3 py-2 rounded-lg border border-red-400/30"
                    activeOpacity={0.75}
                >
                    <Text className="text-red-200 text-xs font-bold uppercase">
                        {t('common.retry', 'Retry')}
                    </Text>
                </TouchableOpacity>
            </View>
        );
    };

    const renderEmpty = () => (
        <View
            className="rounded-3xl p-8 items-center border border-white/10"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
        >
            <View
                className="w-14 h-14 rounded-2xl items-center justify-center mb-4"
                style={{ backgroundColor: 'rgba(14, 165, 233, 0.12)' }}
            >
                <Route size={26} color="#38bdf8" />
            </View>
            <Text className="text-white font-bold text-lg text-center mb-2">
                {t('saved.emptyTitle', 'No saved itineraries')}
            </Text>
            <Text className="text-slate-400 text-sm text-center leading-5 mb-5 max-w-md">
                {t(
                    'saved.emptyDesc',
                    'Generate an itinerary in the guide, then save it here to find it later.'
                )}
            </Text>
            <TouchableOpacity
                onPress={() => router.push('/(protected)/home')}
                activeOpacity={0.85}
                className="rounded-xl py-3 px-5 flex-row items-center"
                style={{ backgroundColor: '#0ea5e9' }}
            >
                <Route size={16} color="#ffffff" />
                <Text className="text-white font-bold text-sm ml-2">
                    {t('saved.planTrip', 'Plan a trip')}
                </Text>
            </TouchableOpacity>
        </View>
    );

    const renderItem = (item: SavedItinerary) => {
        const { days, steps, cities, visitMinutes } = summarize(item.itinerary);
        const created = new Date(item.created_at);
        const dateLabel = Number.isNaN(created.getTime())
            ? ''
            : created.toLocaleDateString(i18n.language || 'fr');
        const isDeleting = deletingId === item.id;
        return (
            <View
                key={item.id}
                className="rounded-3xl p-4 mb-3 border border-white/10"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)' }}
            >
                <View className="flex-row items-start">
                    <TouchableOpacity
                        onPress={() => handleOpen(item)}
                        activeOpacity={0.78}
                        className="flex-1"
                    >
                        <View className="flex-row items-start">
                            <View
                                className="w-11 h-11 rounded-2xl items-center justify-center mr-3"
                                style={{ backgroundColor: 'rgba(14, 165, 233, 0.14)' }}
                            >
                                <Route size={20} color="#38bdf8" />
                            </View>
                            <View className="flex-1">
                                <Text
                                    className="text-white font-bold text-base"
                                    numberOfLines={1}
                                >
                                    {item.title}
                                </Text>
                                <View className="flex-row flex-wrap items-center mt-1.5 gap-x-3 gap-y-1">
                                    {dateLabel.length > 0 && (
                                        <View className="flex-row items-center">
                                            <Calendar size={12} color="#94a3b8" />
                                            <Text className="text-slate-400 text-[11px] ml-1">
                                                {dateLabel}
                                            </Text>
                                        </View>
                                    )}
                                    <View className="flex-row items-center">
                                        <Clock size={12} color="#94a3b8" />
                                        <Text className="text-slate-400 text-[11px] ml-1">
                                            {t('saved.days', '{{count}} day(s)').replace(
                                                '{{count}}',
                                                String(days)
                                            )}
                                        </Text>
                                    </View>
                                    <View className="flex-row items-center">
                                        <MapPin size={12} color="#94a3b8" />
                                        <Text className="text-slate-400 text-[11px] ml-1">
                                            {t('saved.stops', '{{count}} stop(s)').replace(
                                                '{{count}}',
                                                String(steps)
                                            )}
                                        </Text>
                                    </View>
                                    {visitMinutes > 0 && (
                                        <Text className="text-slate-500 text-[11px]">
                                            {Math.round(visitMinutes / 60)}h
                                        </Text>
                                    )}
                                </View>
                                {cities.length > 0 && (
                                    <Text
                                        className="text-sky-300/80 text-xs mt-2"
                                        numberOfLines={1}
                                    >
                                        {cities}
                                    </Text>
                                )}
                            </View>
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => confirmDelete(item)}
                        disabled={isDeleting}
                        activeOpacity={0.75}
                        className="w-10 h-10 rounded-xl items-center justify-center ml-2 border border-red-500/20"
                        style={{ backgroundColor: 'rgba(239, 68, 68, 0.08)' }}
                        accessibilityLabel={t('saved.deleteTitle', 'Delete itinerary')}
                    >
                        {isDeleting ? (
                            <ActivityIndicator size="small" color="#ef4444" />
                        ) : (
                            <Trash2 size={16} color="#ef4444" />
                        )}
                    </TouchableOpacity>
                </View>
                <TouchableOpacity
                    onPress={() => handleOpen(item)}
                    activeOpacity={0.78}
                    className="mt-3 pt-3 border-t border-white/5 flex-row items-center justify-end"
                >
                    <Text className="text-sky-400 text-xs font-bold uppercase tracking-wide mr-1">
                        {t('saved.open', 'Open')}
                    </Text>
                    <ChevronRight size={15} color="#38bdf8" />
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <View className="flex-1 overflow-hidden" style={{ backgroundColor: '#020617' }}>
            <View className="absolute inset-0 pointer-events-none">
                <View className="absolute top-[-10%] right-[-5%] w-[600px] h-[600px] rounded-full opacity-10 bg-sky-600 blur-[120px]" />
                <View className="absolute bottom-[0%] left-[10%] w-[500px] h-[500px] rounded-full opacity-5 bg-indigo-600 blur-[100px]" />
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => void load('refresh')}
                        tintColor="#38bdf8"
                    />
                }
                contentContainerStyle={{
                    paddingTop: isDesktop ? 40 : 60,
                    paddingBottom: isDesktop ? 40 : 130,
                    paddingHorizontal: isDesktop ? 60 : isTablet ? 40 : 24,
                    flexGrow: 1,
                }}
            >
                <View
                    style={{
                        maxWidth: isDesktop ? 1000 : isTablet ? 720 : undefined,
                        width: '100%',
                        alignSelf: 'center',
                    }}
                >
                    {renderHeader()}
                    {renderError()}
                    {renderSaveCurrent()}
                    {loading ? (
                        <View className="py-16 items-center">
                            <ActivityIndicator size="large" color="#38bdf8" />
                            <Text className="text-slate-400 text-sm mt-4">
                                {t('common.loading', 'Loading...')}
                            </Text>
                        </View>
                    ) : items.length === 0 ? (
                        renderEmpty()
                    ) : (
                        items.map(renderItem)
                    )}
                </View>
            </ScrollView>
        </View>
    );
}
