import { Check, Minus, Plus, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Modal,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { guideApi } from '../services/guideApi';
import { useGuideStore } from '../stores/guideStore';
import type { Language } from '../types/messages';
import { formatCityLabel } from '../utils/mapGeometry';
import {
    CATALOG_CITIES,
    DEFAULT_PREFERENCES_FORM,
    INTEREST_OPTIONS,
    PACE_OPTIONS,
    TRANSPORT_OPTIONS,
    validatePreferencesForm,
    type PreferencesFormValues,
} from '../utils/preferencesValidation';

export interface PreferencesModalProps {
    visible: boolean;
    onClose: () => void;
    onItineraryGenerated?: () => void;
}

export default function PreferencesModal({
    visible,
    onClose,
    onItineraryGenerated,
}: PreferencesModalProps) {
    const { t, i18n } = useTranslation();
    const existingPreferences = useGuideStore((s) => s.preferences);
    const setPreferences = useGuideStore((s) => s.setPreferences);
    const setItinerary = useGuideStore((s) => s.setItinerary);
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const sendPreferencesAction = useGuideStore((s) => s.sendPreferencesAction);

    const [form, setForm] = useState<PreferencesFormValues>(DEFAULT_PREFERENCES_FORM);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!visible) return;
        setErrors({});
        setSubmitError(null);
        const lang: Language =
            i18n.language === 'en' || i18n.language === 'ar' || i18n.language === 'fr'
                ? i18n.language
                : 'fr';
        if (existingPreferences) {
            setForm({
                city_ids: existingPreferences.city_ids,
                days: String(existingPreferences.days),
                hours_per_day: String(existingPreferences.hours_per_day),
                start_time: existingPreferences.start_time,
                interests: existingPreferences.interests,
                pace: existingPreferences.pace,
                transport: existingPreferences.transport,
                step_free_only: existingPreferences.accessibility.step_free_only,
                rest_breaks: existingPreferences.accessibility.rest_breaks,
                max_walk_km_per_day:
                    existingPreferences.accessibility.max_walk_km_per_day !== null
                        ? String(existingPreferences.accessibility.max_walk_km_per_day)
                        : '',
                language: existingPreferences.language,
            });
        } else {
            setForm({ ...DEFAULT_PREFERENCES_FORM, language: lang });
        }
    }, [visible, existingPreferences, i18n.language]);

    const toggleCity = (city: string) => {
        setForm((prev) => {
            const exists = prev.city_ids.includes(city);
            return {
                ...prev,
                city_ids: exists
                    ? prev.city_ids.filter((c) => c !== city)
                    : [...prev.city_ids, city],
            };
        });
    };

    const toggleInterest = (interest: string) => {
        setForm((prev) => {
            const exists = prev.interests.includes(interest);
            return {
                ...prev,
                interests: exists
                    ? prev.interests.filter((i) => i !== interest)
                    : [...prev.interests, interest],
            };
        });
    };

    const adjustDays = (delta: number) => {
        setForm((prev) => {
            const current = Number.isInteger(Number(prev.days)) ? Number(prev.days) : 1;
            const next = Math.min(14, Math.max(1, current + delta));
            return { ...prev, days: String(next) };
        });
    };

    const handleSubmit = async () => {
        const result = validatePreferencesForm(form);
        if (!result.valid || !result.payload) {
            setErrors(result.errors);
            return;
        }

        setErrors({});
        setSubmitError(null);
        setSubmitting(true);

        try {
            setPreferences(result.payload);

            // Sync with active voice session when connected
            if (isWebRTCConnected && sendPreferencesAction) {
                await sendPreferencesAction(result.payload);
            }

            // Generate itinerary via REST so map displays it immediately
            const itinerary = await guideApi.generateItinerary(result.payload);
            setItinerary(itinerary, 'rest');
            onItineraryGenerated?.();
            onClose();
        } catch (err) {
            const message =
                err instanceof Error
                    ? err.message
                    : 'Unable to generate itinerary. Check backend availability.';
            setSubmitError(message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View
                className="flex-1 items-center justify-center p-4"
                style={{ backgroundColor: 'rgba(2, 6, 23, 0.8)' }}
            >
                <View
                    className="w-full max-w-lg rounded-3xl border border-white/10 overflow-hidden"
                    style={{ backgroundColor: '#0f172a', maxHeight: '90%' }}
                >
                    {/* Header */}
                    <View className="flex-row items-center justify-between px-6 py-4 border-b border-white/10">
                        <View>
                            <Text className="text-white text-lg font-bold">
                                {t('preferences.title', 'Travel Preferences')}
                            </Text>
                            <Text className="text-slate-400 text-xs mt-0.5">
                                {isWebRTCConnected
                                    ? t('preferences.syncedWithVoice', 'Synced with active voice session')
                                    : t('preferences.restMode', 'Generates itinerary via REST API')}
                            </Text>
                        </View>
                        <TouchableOpacity
                            onPress={onClose}
                            className="w-8 h-8 rounded-full bg-slate-800 items-center justify-center"
                        >
                            <X size={16} color="#94a3b8" />
                        </TouchableOpacity>
                    </View>

                    <ScrollView className="px-6 py-4" showsVerticalScrollIndicator={false}>
                        {/* Cities */}
                        <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                            {t('preferences.destinations', 'Destinations')}
                        </Text>
                        <View className="flex-row flex-wrap gap-2 mb-1">
                            {CATALOG_CITIES.map((city) => {
                                const selected = form.city_ids.includes(city);
                                return (
                                    <TouchableOpacity
                                        key={city}
                                        onPress={() => toggleCity(city)}
                                        className="px-3 py-2 rounded-xl border"
                                        style={{
                                            backgroundColor: selected
                                                ? 'rgba(14, 165, 233, 0.2)'
                                                : 'rgba(30, 41, 59, 0.6)',
                                            borderColor: selected
                                                ? '#38bdf8'
                                                : 'rgba(255,255,255,0.08)',
                                        }}
                                    >
                                        <Text
                                            className="text-xs font-semibold"
                                            style={{ color: selected ? '#e0f2fe' : '#cbd5e1' }}
                                        >
                                            {formatCityLabel(city)}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        {errors.city_ids && (
                            <Text className="text-red-400 text-xs mb-3">
                                {t('preferences.errors.city_ids', errors.city_ids)}
                            </Text>
                        )}

                        {/* Days, Hours, Start time */}
                        <View className="flex-row gap-3 mt-4 mb-1">
                            <View className="flex-1">
                                <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                                    {t('preferences.days', 'Days')}
                                </Text>
                                <View className="flex-row items-center justify-between px-2 py-1.5 rounded-xl bg-slate-800/70 border border-white/10">
                                    <TouchableOpacity
                                        onPress={() => adjustDays(-1)}
                                        className="p-1.5 rounded-lg bg-slate-700"
                                    >
                                        <Minus size={14} color="#e2e8f0" />
                                    </TouchableOpacity>
                                    <Text className="text-white font-bold text-sm">
                                        {form.days}
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() => adjustDays(1)}
                                        className="p-1.5 rounded-lg bg-slate-700"
                                    >
                                        <Plus size={14} color="#e2e8f0" />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <View className="flex-1">
                                <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                                    {t('preferences.hoursPerDay', 'Hours / day')}
                                </Text>
                                <TextInput
                                    value={form.hours_per_day}
                                    onChangeText={(v) => setForm((p) => ({ ...p, hours_per_day: v }))}
                                    keyboardType="numeric"
                                    placeholder="6"
                                    placeholderTextColor="#64748b"
                                    className="px-3 py-2.5 rounded-xl bg-slate-800/70 border border-white/10 text-white text-sm"
                                />
                            </View>

                            <View className="flex-1">
                                <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                                    {t('preferences.start', 'Start')}
                                </Text>
                                <TextInput
                                    value={form.start_time}
                                    onChangeText={(v) => setForm((p) => ({ ...p, start_time: v }))}
                                    placeholder="09:00"
                                    placeholderTextColor="#64748b"
                                    className="px-3 py-2.5 rounded-xl bg-slate-800/70 border border-white/10 text-white text-sm"
                                />
                            </View>
                        </View>
                        {(errors.days || errors.hours_per_day || errors.start_time) && (
                            <Text className="text-red-400 text-xs mb-3">
                                {errors.days
                                    ? t('preferences.errors.days', errors.days)
                                    : errors.hours_per_day
                                        ? t('preferences.errors.hours_per_day', errors.hours_per_day)
                                        : t('preferences.errors.start_time', errors.start_time)}
                            </Text>
                        )}

                        {/* Interests */}
                        <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mt-4 mb-2">
                            {t('preferences.interests', 'Interests')}
                        </Text>
                        <View className="flex-row flex-wrap gap-2 mb-4">
                            {INTEREST_OPTIONS.map((interest) => {
                                const selected = form.interests.includes(interest);
                                return (
                                    <TouchableOpacity
                                        key={interest}
                                        onPress={() => toggleInterest(interest)}
                                        className="px-3 py-1.5 rounded-xl border"
                                        style={{
                                            backgroundColor: selected
                                                ? 'rgba(139, 92, 246, 0.22)'
                                                : 'rgba(30, 41, 59, 0.6)',
                                            borderColor: selected
                                                ? '#a78bfa'
                                                : 'rgba(255,255,255,0.08)',
                                        }}
                                    >
                                        <Text
                                            className="text-xs font-medium"
                                            style={{ color: selected ? '#ede9fe' : '#cbd5e1' }}
                                        >
                                            {t(`itinerary.interests.${interest}`, interest)}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* Pace & Transport */}
                        <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                            {t('preferences.pace', 'Pace')}
                        </Text>
                        <View className="flex-row gap-2 mb-4">
                            {PACE_OPTIONS.map((pace) => {
                                const selected = form.pace === pace;
                                return (
                                    <TouchableOpacity
                                        key={pace}
                                        onPress={() => setForm((p) => ({ ...p, pace }))}
                                        className="flex-1 py-2 rounded-xl border items-center"
                                        style={{
                                            backgroundColor: selected
                                                ? 'rgba(14, 165, 233, 0.2)'
                                                : 'rgba(30, 41, 59, 0.6)',
                                            borderColor: selected
                                                ? '#38bdf8'
                                                : 'rgba(255,255,255,0.08)',
                                        }}
                                    >
                                        <Text
                                            className="text-xs font-semibold"
                                            style={{ color: selected ? '#e0f2fe' : '#cbd5e1' }}
                                        >
                                            {t(`itinerary.pace.${pace}`, pace)}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                            {t('preferences.transport', 'Transport')}
                        </Text>
                        <View className="flex-row gap-2 mb-4">
                            {TRANSPORT_OPTIONS.map((transport) => {
                                const selected = form.transport === transport;
                                return (
                                    <TouchableOpacity
                                        key={transport}
                                        onPress={() => setForm((p) => ({ ...p, transport }))}
                                        className="flex-1 py-2 rounded-xl border items-center"
                                        style={{
                                            backgroundColor: selected
                                                ? 'rgba(16, 185, 129, 0.18)'
                                                : 'rgba(30, 41, 59, 0.6)',
                                            borderColor: selected
                                                ? '#34d399'
                                                : 'rgba(255,255,255,0.08)',
                                        }}
                                    >
                                        <Text
                                            className="text-xs font-semibold capitalize"
                                            style={{ color: selected ? '#d1fae5' : '#cbd5e1' }}
                                        >
                                            {t(`preferences.transportModes.${transport}`, transport)}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* Accessibility */}
                        <Text className="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">
                            {t('preferences.accessibility', 'Accessibility')}
                        </Text>
                        <View className="gap-2 mb-3">
                            {[
                                {
                                    key: 'step_free_only' as const,
                                    label: t(
                                        'itinerary.accessibility.step_free_only',
                                        'Step-free access only'
                                    ),
                                },
                                {
                                    key: 'rest_breaks' as const,
                                    label: t(
                                        'itinerary.accessibility.rest_breaks',
                                        'Include rest breaks'
                                    ),
                                },
                            ].map((item) => {
                                const enabled = form[item.key];
                                return (
                                    <TouchableOpacity
                                        key={item.key}
                                        onPress={() =>
                                            setForm((p) => ({ ...p, [item.key]: !p[item.key] }))
                                        }
                                        className="flex-row items-center p-3 rounded-xl border border-white/10 bg-slate-800/50"
                                    >
                                        <View
                                            className="w-5 h-5 rounded-md items-center justify-center mr-3 border"
                                            style={{
                                                backgroundColor: enabled ? '#0ea5e9' : 'transparent',
                                                borderColor: enabled ? '#38bdf8' : '#64748b',
                                            }}
                                        >
                                            {enabled && <Check size={12} color="#ffffff" />}
                                        </View>
                                        <Text className="text-slate-200 text-xs flex-1">
                                            {item.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <View className="mb-2">
                            <Text className="text-slate-400 text-xs mb-1.5">
                                {t(
                                    'itinerary.accessibility.max_walk_km_per_day',
                                    'Max walking distance per day (km, optional)'
                                )}
                            </Text>
                            <TextInput
                                value={form.max_walk_km_per_day}
                                onChangeText={(v) =>
                                    setForm((p) => ({ ...p, max_walk_km_per_day: v }))
                                }
                                keyboardType="numeric"
                                placeholder={t('preferences.walkPlaceholder', 'e.g., 5')}
                                placeholderTextColor="#64748b"
                                className="px-3 py-2.5 rounded-xl bg-slate-800/70 border border-white/10 text-white text-sm"
                            />
                            {errors.max_walk_km_per_day && (
                                <Text className="text-red-400 text-xs mt-1">
                                    {t(
                                        'preferences.errors.max_walk_km_per_day',
                                        errors.max_walk_km_per_day
                                    )}
                                </Text>
                            )}
                        </View>

                        {submitError && (
                            <View className="rounded-xl p-3 mt-2 bg-red-500/10 border border-red-500/30">
                                <Text className="text-red-300 text-xs">{submitError}</Text>
                            </View>
                        )}
                    </ScrollView>

                    {/* Footer */}
                    <View className="flex-row gap-3 px-6 py-4 border-t border-white/10">
                        <TouchableOpacity
                            onPress={onClose}
                            disabled={submitting}
                            className="flex-1 py-3 rounded-xl border border-white/10 bg-slate-800/60 items-center"
                        >
                            <Text className="text-slate-300 font-semibold text-sm">
                                {t('common.cancel', 'Cancel')}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => void handleSubmit()}
                            disabled={submitting}
                            className="flex-1 py-3 rounded-xl items-center justify-center flex-row"
                            style={{ backgroundColor: submitting ? '#0369a1' : '#0ea5e9' }}
                        >
                            {submitting ? (
                                <ActivityIndicator size="small" color="#ffffff" />
                            ) : (
                                <Text className="text-white font-bold text-sm">
                                    {t('preferences.generate', 'Generate Itinerary')}
                                </Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}
