import {
    AlertTriangle,
    Calendar,
    Check,
    Clock,
    MapPin,
    Navigation,
    Route,
    SlidersHorizontal,
    Trash2,
} from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TouchableOpacity, View } from 'react-native';
import type { Itinerary } from '../types/itinerary';
import type { Step, StepFocusPayload } from '../types/messages';
import {
    formatCityLabel,
    getDayColor,
    getStepVisualState,
} from '../utils/mapGeometry';

export interface ItineraryPanelProps {
    itinerary: Itinerary | null;
    activeStep: StepFocusPayload | null;
    completedStepIndices: number[];
    inspectedStepIndex?: number | null;
    onSelectStep: (step: Step, day: number) => void;
    onOpenPreferences: () => void;
    onClearItinerary?: () => void;
}

function formatDuration(minutes: number): string {
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const rem = minutes % 60;
    return rem > 0 ? `${hours}h${rem}` : `${hours}h`;
}

export default function ItineraryPanel({
    itinerary,
    activeStep,
    completedStepIndices,
    inspectedStepIndex = null,
    onSelectStep,
    onOpenPreferences,
    onClearItinerary,
}: ItineraryPanelProps) {
    const { t } = useTranslation();
    if (!itinerary) {
        return (
            <View
                className="rounded-3xl p-6 border border-white/10"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)' }}
            >
                <View className="w-12 h-12 rounded-2xl items-center justify-center mb-4 bg-sky-500/15 border border-sky-500/30">
                    <Route size={22} color="#38bdf8" />
                </View>
                <Text className="text-white font-bold text-base mb-1.5">
                    {t('tour.emptyTitle', 'No active itinerary')}
                </Text>
                <Text className="text-slate-400 text-xs leading-5 mb-5">
                    {t(
                        'tour.emptyDesc',
                        'Generate a personalized day-by-day route using your preferences, or ask the AI voice guide on the Home screen.'
                    )}
                </Text>
                <TouchableOpacity
                    onPress={onOpenPreferences}
                    activeOpacity={0.85}
                    className="rounded-xl py-3 px-4 flex-row items-center justify-center"
                    style={{ backgroundColor: '#0ea5e9' }}
                >
                    <SlidersHorizontal size={16} color="#ffffff" />
                    <Text className="text-white font-bold text-sm ml-2">
                        {t('map.planTrip', 'Plan Trip')}
                    </Text>
                </TouchableOpacity>
            </View>
        );
    }

    const { summary, days, warnings } = itinerary;

    return (
        <View>
            {/* Header & actions */}
            <View className="flex-row items-center justify-between mb-3">
                <Text className="text-white font-bold text-lg tracking-tight">
                    {t('tour.title', 'Itinerary')}
                </Text>
                <View className="flex-row items-center gap-2">
                    <TouchableOpacity
                        onPress={onOpenPreferences}
                        activeOpacity={0.8}
                        className="px-2.5 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 flex-row items-center"
                    >
                        <SlidersHorizontal size={12} color="#38bdf8" />
                        <Text className="text-sky-300 text-xs font-semibold ml-1">
                            {t('common.edit', 'Edit')}
                        </Text>
                    </TouchableOpacity>
                    {onClearItinerary && (
                        <TouchableOpacity
                            onPress={onClearItinerary}
                            activeOpacity={0.8}
                            className="p-1.5 rounded-lg border border-white/10 bg-slate-800/60"
                        >
                            <Trash2 size={14} color="#94a3b8" />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {/* Summary card */}
            <View
                className="rounded-2xl p-3.5 mb-4 border border-white/10"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)' }}
            >
                <View className="flex-row justify-between">
                    <View className="items-center flex-1">
                        <Calendar size={14} color="#38bdf8" />
                        <Text className="text-white font-bold text-sm mt-1">
                            {summary.days}d
                        </Text>
                        <Text className="text-slate-500 text-[10px]">{t('tour.days', 'Days')}</Text>
                    </View>
                    <View className="items-center flex-1 border-l border-white/5">
                        <Clock size={14} color="#a78bfa" />
                        <Text className="text-white font-bold text-sm mt-1">
                            {formatDuration(summary.total_visit_min)}
                        </Text>
                        <Text className="text-slate-500 text-[10px]">{t('tour.visit', 'Visit')}</Text>
                    </View>
                    <View className="items-center flex-1 border-l border-white/5">
                        <Navigation size={14} color="#34d399" />
                        <Text className="text-white font-bold text-sm mt-1">
                            {formatDuration(summary.total_travel_min)}
                        </Text>
                        <Text className="text-slate-500 text-[10px]">{t('tour.travel', 'Travel')}</Text>
                    </View>
                    <View className="items-center flex-1 border-l border-white/5">
                        <MapPin size={14} color="#fbbf24" />
                        <Text className="text-white font-bold text-sm mt-1">
                            {summary.total_distance_km.toFixed(1)}
                        </Text>
                        <Text className="text-slate-500 text-[10px]">{t('tour.km', 'km')}</Text>
                    </View>
                </View>
            </View>

            {/* Warnings */}
            {warnings.length > 0 && (
                <View
                    className="rounded-2xl p-3 mb-4 border border-amber-500/30"
                    style={{ backgroundColor: 'rgba(245, 158, 11, 0.08)' }}
                >
                    {warnings.map((warning, idx) => (
                        <View
                            key={`${idx}-${warning}`}
                            className={`flex-row items-start ${idx > 0 ? 'mt-1.5' : ''}`}
                        >
                            <AlertTriangle size={13} color="#fbbf24" style={{ marginTop: 2 }} />
                            <Text className="text-amber-200 text-xs ml-2 flex-1 leading-4">
                                {warning}
                            </Text>
                        </View>
                    ))}
                </View>
            )}

            {/* Day-by-day steps */}
            {days.map((dayPlan) => {
                const dayColor = getDayColor(dayPlan.day);
                return (
                    <View key={`day-${dayPlan.day}`} className="mb-5">
                        <View className="flex-row items-center mb-2.5 px-1">
                            <View
                                className="w-2.5 h-2.5 rounded-full mr-2"
                                style={{ backgroundColor: dayColor }}
                            />
                            <Text className="text-white font-bold text-sm">
                                {t('map.dayLabel', { day: dayPlan.day + 1 })}
                            </Text>
                            <Text className="text-slate-400 text-xs ml-2">
                                {formatCityLabel(dayPlan.city_id)}
                            </Text>
                            <View className="ml-auto bg-slate-800/70 px-2 py-0.5 rounded-md border border-white/10">
                                <Text className="text-slate-400 text-[10px] font-bold">
                                    {dayPlan.steps.length}
                                </Text>
                            </View>
                        </View>

                        {dayPlan.steps.length === 0 ? (
                            <View className="rounded-2xl p-3 border border-white/5 bg-slate-900/40">
                                <Text className="text-slate-500 text-xs">
                                    {t('tour.noStopsForDay', 'No stops scheduled for this day.')}
                                </Text>
                            </View>
                        ) : (
                            <View>
                                {dayPlan.steps.map((step) => {
                                    const baseState = getStepVisualState(
                                        step.index,
                                        activeStep,
                                        completedStepIndices
                                    );
                                    const isActive =
                                        baseState === 'active' ||
                                        inspectedStepIndex === step.index;
                                    const isCompleted = baseState === 'completed';

                                    return (
                                        <TouchableOpacity
                                            key={`step-${step.index}`}
                                            onPress={() => onSelectStep(step, dayPlan.day)}
                                            activeOpacity={0.75}
                                            className="rounded-2xl p-3 mb-2 border"
                                            style={{
                                                backgroundColor: isActive
                                                    ? 'rgba(30, 41, 59, 0.92)'
                                                    : 'rgba(15, 23, 42, 0.5)',
                                                borderColor: isActive
                                                    ? dayColor
                                                    : isCompleted
                                                        ? 'rgba(16, 185, 129, 0.35)'
                                                        : 'rgba(255, 255, 255, 0.06)',
                                            }}
                                        >
                                            <View className="flex-row items-start">
                                                <View
                                                    className="w-7 h-7 rounded-full items-center justify-center mr-3 mt-0.5"
                                                    style={{
                                                        backgroundColor: isCompleted
                                                            ? '#10b981'
                                                            : isActive
                                                                ? dayColor
                                                                : 'rgba(30, 41, 59, 0.9)',
                                                        borderWidth: isActive ? 2 : 1.5,
                                                        borderColor: isActive
                                                            ? '#ffffff'
                                                            : isCompleted
                                                                ? '#a7f3d0'
                                                                : dayColor,
                                                    }}
                                                >
                                                    {isCompleted && !isActive ? (
                                                        <Check size={13} color="#ffffff" />
                                                    ) : (
                                                        <Text className="text-white text-xs font-bold">
                                                            {step.index + 1}
                                                        </Text>
                                                    )}
                                                </View>

                                                <View className="flex-1">
                                                    <Text
                                                        className="font-semibold text-sm text-white"
                                                        numberOfLines={1}
                                                    >
                                                        {step.poi.name}
                                                    </Text>
                                                    <View className="flex-row flex-wrap items-center mt-1 gap-x-2">
                                                        <Text className="text-slate-400 text-[11px]">
                                                            {step.arrival}–{step.departure}
                                                        </Text>
                                                        <Text className="text-slate-500 text-[11px]">
                                                            • {step.visit_minutes} min
                                                        </Text>
                                                        <Text className="text-slate-500 text-[10px] capitalize">
                                                            • {step.poi.category}
                                                        </Text>
                                                    </View>
                                                    {step.leg_from_previous && (
                                                        <Text className="text-slate-500 text-[10px] mt-1">
                                                            ↳ {step.leg_from_previous.duration_min} min ({step.leg_from_previous.mode}, {step.leg_from_previous.distance_m} m)
                                                        </Text>
                                                    )}
                                                </View>
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        )}
                    </View>
                );
            })}
        </View>
    );
}
