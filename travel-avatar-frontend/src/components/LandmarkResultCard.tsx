import {
    AlertCircle,
    CheckCircle2,
    HelpCircle,
    MapPin,
    X,
} from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TouchableOpacity, View } from 'react-native';
import type { LandmarkRef, LandmarkResult } from '../types/messages';

export interface LandmarkResultCardProps {
    result: LandmarkResult;
    onViewOnMap?: (landmark: LandmarkRef) => void;
    onDismiss?: () => void;
    compact?: boolean;
}

function formatPercent(score: number | undefined): string {
    if (typeof score !== 'number' || !Number.isFinite(score)) return '—';
    return `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%`;
}

/**
 * Displays M1 landmark recognition results for all contract statuses:
 * recognized, uncertain, and unknown — reusing server contracts without fabricating data.
 */
export default function LandmarkResultCard({
    result,
    onViewOnMap,
    onDismiss,
    compact = false,
}: LandmarkResultCardProps) {
    const { t } = useTranslation();
    const { status, landmark, top_k: topK } = result;

    const primaryCandidate =
        landmark && topK.find((c) => c.id === landmark.id)
            ? topK.find((c) => c.id === landmark.id)
            : topK[0];

    const alternatives =
        status === 'recognized'
            ? topK.filter((c) => c.id !== landmark?.id).slice(0, 2)
            : topK.slice(0, 3);

    const palette =
        status === 'recognized'
            ? {
                  border: 'rgba(16, 185, 129, 0.35)',
                  bg: 'rgba(16, 185, 129, 0.1)',
                  accent: '#34d399',
                  badgeBg: 'rgba(16, 185, 129, 0.18)',
                  label: t('landmark.recognized', 'Landmark recognized'),
                  Icon: CheckCircle2,
              }
            : status === 'uncertain'
                ? {
                      border: 'rgba(245, 158, 11, 0.35)',
                      bg: 'rgba(245, 158, 11, 0.1)',
                      accent: '#fbbf24',
                      badgeBg: 'rgba(245, 158, 11, 0.18)',
                      label: t('landmark.uncertain', 'Uncertain recognition'),
                      Icon: AlertCircle,
                  }
                : {
                      border: 'rgba(148, 163, 184, 0.3)',
                      bg: 'rgba(30, 41, 59, 0.65)',
                      accent: '#94a3b8',
                      badgeBg: 'rgba(148, 163, 184, 0.18)',
                      label: t('landmark.unknown', 'Unknown landmark'),
                      Icon: HelpCircle,
                  };

    const StatusIcon = palette.Icon;

    return (
        <View
            className={`rounded-2xl border ${compact ? 'p-3' : 'p-3.5'}`}
            style={{
                backgroundColor: palette.bg,
                borderColor: palette.border,
            }}
        >
            {/* Header row */}
            <View className="flex-row items-center justify-between gap-2 mb-2">
                <View
                    className="flex-row items-center px-2.5 py-1 rounded-full"
                    style={{ backgroundColor: palette.badgeBg }}
                >
                    <StatusIcon size={12} color={palette.accent} />
                    <Text
                        className="text-[10px] font-bold uppercase tracking-wider ml-1.5"
                        style={{ color: palette.accent }}
                    >
                        {palette.label}
                    </Text>
                </View>

                <View className="flex-row items-center gap-2">
                    {status === 'recognized' && primaryCandidate && (
                        <Text
                            className="text-[11px] font-bold"
                            style={{ color: palette.accent }}
                        >
                            {t('landmark.confidence', 'Confidence')}: {formatPercent(primaryCandidate.score)}
                        </Text>
                    )}
                    {onDismiss && (
                        <TouchableOpacity
                            onPress={onDismiss}
                            activeOpacity={0.7}
                            className="p-1 rounded-full bg-slate-900/50"
                            accessibilityLabel={t('common.cancel', 'Dismiss')}
                        >
                            <X size={12} color="#94a3b8" />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {/* Recognized landmark body */}
            {status === 'recognized' && landmark && (
                <View>
                    <Text className="text-white font-bold text-sm" numberOfLines={2}>
                        {landmark.name}
                    </Text>
                    <Text className="text-slate-300 text-xs mt-0.5">{landmark.city}</Text>

                    {alternatives.length > 0 && (
                        <View className="mt-2 pt-2 border-t border-white/10">
                            <Text className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider mb-1">
                                {t('landmark.alternatives', 'Other candidates')}
                            </Text>
                            {alternatives.map((cand) => (
                                <View
                                    key={cand.id}
                                    className="flex-row items-center justify-between py-0.5"
                                >
                                    <Text
                                        className="text-slate-300 text-xs flex-1 mr-2"
                                        numberOfLines={1}
                                    >
                                        {cand.name}
                                    </Text>
                                    <Text className="text-slate-400 text-[11px] font-semibold">
                                        {formatPercent(cand.score)}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {onViewOnMap && (
                        <TouchableOpacity
                            onPress={() => onViewOnMap(landmark)}
                            activeOpacity={0.85}
                            className="mt-2.5 py-2 px-3 rounded-xl flex-row items-center justify-center"
                            style={{ backgroundColor: 'rgba(16, 185, 129, 0.22)' }}
                        >
                            <MapPin size={13} color="#6ee7b7" />
                            <Text className="text-emerald-200 text-xs font-bold ml-1.5">
                                {t('landmark.viewOnMap', 'View on map')}
                            </Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}

            {/* Uncertain recognition body */}
            {status === 'uncertain' && (
                <View>
                    <Text className="text-amber-100 text-xs leading-4 mb-2">
                        {t(
                            'landmark.uncertainHint',
                            'Several landmarks match closely. Try a clearer angle or pick the closest candidate.'
                        )}
                    </Text>
                    {alternatives.length > 0 && (
                        <View className="gap-1">
                            {alternatives.map((cand) => (
                                <View
                                    key={cand.id}
                                    className="flex-row items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900/50 border border-white/5"
                                >
                                    <Text
                                        className="text-slate-200 text-xs flex-1 mr-2"
                                        numberOfLines={1}
                                    >
                                        {cand.name}
                                    </Text>
                                    <Text className="text-amber-300 text-[11px] font-bold">
                                        {formatPercent(cand.score)}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}
                </View>
            )}

            {/* Unknown landmark body */}
            {status === 'unknown' && (
                <View>
                    <Text className="text-slate-300 text-xs leading-4">
                        {t(
                            'landmark.unknownHint',
                            'This landmark could not be identified with confidence. Please take another photo closer to the monument.'
                        )}
                    </Text>
                    {topK[0] && (
                        <Text className="text-slate-400 text-[11px] mt-1.5">
                            {t('landmark.closestLowScore', 'Closest match (low confidence)')}:{' '}
                            {topK[0].name} ({formatPercent(topK[0].score)})
                        </Text>
                    )}
                </View>
            )}
        </View>
    );
}
