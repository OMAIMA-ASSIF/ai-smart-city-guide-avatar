import {
    ChevronLeft,
    ChevronRight,
    Radio,
    RotateCcw,
    Square,
    Volume2,
    VolumeX,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TouchableOpacity, View } from 'react-native';
import { ttsService } from '../services/ttsService';
import { useGuideStore } from '../stores/guideStore';
import type { Language } from '../types/messages';
import {
    computeNavigationTargets,
    flattenItinerarySteps,
} from '../utils/mapGeometry';
import type { StepControlAction } from '../utils/webrtcMessages';

export interface TourControlBarProps {
    inspectedStepIndex?: number | null;
}

export default function TourControlBar({ inspectedStepIndex = null }: TourControlBarProps) {
    const { t, i18n } = useTranslation();
    const itinerary = useGuideStore((s) => s.itinerary);
    const itinerarySource = useGuideStore((s) => s.itinerarySource);
    const activeStep = useGuideStore((s) => s.activeStep);
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const sendStepControlAction = useGuideStore((s) => s.sendStepControlAction);
    const isMuted = useGuideStore((s) => s.isMuted);
    const setMuted = useGuideStore((s) => s.setMuted);
    const [controlError, setControlError] = useState<string | null>(null);
    const [previewSpeaking, setPreviewSpeaking] = useState(false);

    const liveControlsReady =
        isWebRTCConnected && Boolean(sendStepControlAction) && itinerarySource === 'webrtc';

    // Stop fallback preview speech when switching steps, connecting live WebRTC, or unmounting
    useEffect(() => {
        if (liveControlsReady) {
            ttsService.stop();
            setPreviewSpeaking(false);
        }
    }, [liveControlsReady]);

    useEffect(() => {
        return () => {
            ttsService.stop();
        };
    }, []);

    if (!itinerary) return null;

    const steps = flattenItinerarySteps(itinerary);
    if (steps.length === 0) return null;

    const nav = computeNavigationTargets(itinerary, activeStep);

    const displayedIndex =
        nav.currentIndex !== null
            ? nav.currentIndex
            : inspectedStepIndex;
    const displayedItem =
        displayedIndex !== null
            ? steps.find((item) => item.step.index === displayedIndex) ?? null
            : null;

    const handleControl = async (action: StepControlAction) => {
        setControlError(null);
        if (!liveControlsReady || !sendStepControlAction) {
            setControlError(
                t(
                    'tour.disconnectedError',
                    'Voice session disconnected. Connect on Home for live narration.'
                )
            );
            return;
        }
        const ok = await sendStepControlAction(action);
        if (!ok) {
            setControlError(
                t('tour.sendError', 'Could not send command to the active voice session.')
            );
        }
    };

    const handleToggleMute = () => {
        const nextMuted = !isMuted;
        setMuted(nextMuted);
        ttsService.setMuted(nextMuted);
        if (nextMuted) {
            setPreviewSpeaking(false);
        }
    };

    const handlePreviewListen = () => {
        if (!displayedItem || liveControlsReady) return;
        if (previewSpeaking) {
            ttsService.stop();
            setPreviewSpeaking(false);
            return;
        }
        const lang: Language =
            i18n.language === 'en' || i18n.language === 'ar' || i18n.language === 'fr'
                ? i18n.language
                : 'fr';
        const step = displayedItem.step;
        const summary =
            lang === 'fr'
                ? `Étape ${step.index + 1} : ${step.poi.name}. De ${step.arrival} à ${step.departure}, durée ${step.visit_minutes} minutes.`
                : lang === 'ar'
                    ? `المحطة ${step.index + 1}: ${step.poi.name}. من ${step.arrival} إلى ${step.departure}، المدة ${step.visit_minutes} دقيقة.`
                    : `Stop ${step.index + 1}: ${step.poi.name}. From ${step.arrival} to ${step.departure}, ${step.visit_minutes} minutes.`;

        const started = ttsService.speak(summary, {
            lang,
            onStart: () => setPreviewSpeaking(true),
            onEnd: () => setPreviewSpeaking(false),
            onError: () => setPreviewSpeaking(false),
        });
        if (!started && isMuted) {
            setControlError(
                t('tour.mutedError', 'Audio is muted. Unmute to hear local preview narration.')
            );
        } else if (!started && !ttsService.isSupported()) {
            setControlError(
                t(
                    'tour.ttsUnavailable',
                    'Browser speech synthesis is unavailable on this device.'
                )
            );
        } else {
            setControlError(null);
        }
    };

    const canPrev = liveControlsReady && nav.canPrevious;
    const canRepeat = liveControlsReady && nav.canRepeat;
    const canNext = liveControlsReady && nav.canNext;

    return (
        <View
            className="rounded-2xl px-4 py-3 border border-white/10"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
        >
            <View className="flex-row items-center justify-between gap-3 flex-wrap">
                {/* Active stop label + session badge */}
                <View className="flex-1 min-w-[180px]">
                    <View className="flex-row items-center gap-2 mb-0.5">
                        <View
                            className="flex-row items-center px-2 py-0.5 rounded-full border"
                            style={{
                                backgroundColor: liveControlsReady
                                    ? 'rgba(16, 185, 129, 0.14)'
                                    : 'rgba(148, 163, 184, 0.12)',
                                borderColor: liveControlsReady
                                    ? 'rgba(16, 185, 129, 0.35)'
                                    : 'rgba(148, 163, 184, 0.25)',
                            }}
                        >
                            <Radio
                                size={10}
                                color={liveControlsReady ? '#34d399' : '#94a3b8'}
                            />
                            <Text
                                className="text-[10px] font-bold uppercase tracking-wider ml-1"
                                style={{
                                    color: liveControlsReady ? '#34d399' : '#cbd5e1',
                                }}
                            >
                                {liveControlsReady
                                    ? t('tour.liveTour', 'Live tour')
                                    : t('tour.previewMode', 'Preview mode')}
                            </Text>
                        </View>
                        {displayedItem && (
                            <Text className="text-slate-400 text-[11px] font-semibold">
                                {t('tour.stopCounter', {
                                    current: displayedItem.step.index + 1,
                                    total: nav.totalSteps,
                                })}
                            </Text>
                        )}
                    </View>
                    <Text className="text-white font-semibold text-sm" numberOfLines={1}>
                        {displayedItem
                            ? displayedItem.step.poi.name
                            : t('tour.plannedStops', { count: nav.totalSteps })}
                    </Text>
                </View>

                {/* Navigation & Audio controls */}
                <View className="flex-row items-center gap-2">
                    <TouchableOpacity
                        onPress={handleToggleMute}
                        activeOpacity={0.8}
                        className="p-2 rounded-xl border border-white/10"
                        style={{
                            backgroundColor: isMuted
                                ? 'rgba(239, 68, 68, 0.16)'
                                : 'rgba(30, 41, 59, 0.9)',
                            borderColor: isMuted
                                ? 'rgba(239, 68, 68, 0.35)'
                                : 'rgba(255, 255, 255, 0.1)',
                        }}
                    >
                        {isMuted ? (
                            <VolumeX size={15} color="#f87171" />
                        ) : (
                            <Volume2 size={15} color="#e2e8f0" />
                        )}
                    </TouchableOpacity>

                    {!liveControlsReady && displayedItem && ttsService.isSupported() && (
                        <TouchableOpacity
                            onPress={handlePreviewListen}
                            activeOpacity={0.8}
                            className="px-2.5 py-2 rounded-xl border flex-row items-center"
                            style={{
                                backgroundColor: previewSpeaking
                                    ? 'rgba(239, 68, 68, 0.18)'
                                    : 'rgba(14, 165, 233, 0.16)',
                                borderColor: previewSpeaking
                                    ? 'rgba(239, 68, 68, 0.4)'
                                    : 'rgba(56, 189, 248, 0.35)',
                            }}
                        >
                            {previewSpeaking ? (
                                <Square size={12} color="#f87171" />
                            ) : (
                                <Volume2 size={13} color="#38bdf8" />
                            )}
                            <Text
                                className="text-xs font-semibold ml-1"
                                style={{ color: previewSpeaking ? '#fca5a5' : '#bae6fd' }}
                            >
                                {previewSpeaking
                                    ? t('tour.stop', 'Stop')
                                    : t('tour.listen', 'Listen')}
                            </Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity
                        onPress={() => void handleControl('previous')}
                        disabled={!canPrev}
                        activeOpacity={0.8}
                        className="px-3 py-2 rounded-xl border border-white/10 flex-row items-center"
                        style={{
                            backgroundColor: canPrev
                                ? 'rgba(30, 41, 59, 0.9)'
                                : 'rgba(15, 23, 42, 0.4)',
                            opacity: canPrev ? 1 : 0.45,
                        }}
                    >
                        <ChevronLeft size={16} color="#e2e8f0" />
                        <Text className="text-slate-200 text-xs font-semibold ml-1">
                            {t('tour.prev', 'Prev')}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() => void handleControl('repeat')}
                        disabled={!canRepeat}
                        activeOpacity={0.8}
                        className="p-2 rounded-xl border border-white/10"
                        style={{
                            backgroundColor: canRepeat
                                ? 'rgba(30, 41, 59, 0.9)'
                                : 'rgba(15, 23, 42, 0.4)',
                            opacity: canRepeat ? 1 : 0.45,
                        }}
                    >
                        <RotateCcw size={15} color="#e2e8f0" />
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() => void handleControl('next')}
                        disabled={!canNext}
                        activeOpacity={0.8}
                        className="px-3 py-2 rounded-xl border flex-row items-center"
                        style={{
                            backgroundColor: canNext
                                ? '#0ea5e9'
                                : 'rgba(15, 23, 42, 0.4)',
                            borderColor: canNext
                                ? '#38bdf8'
                                : 'rgba(255, 255, 255, 0.1)',
                            opacity: canNext ? 1 : 0.45,
                        }}
                    >
                        <Text className="text-white text-xs font-bold mr-1">
                            {t('tour.next', 'Next')}
                        </Text>
                        <ChevronRight size={16} color="#ffffff" />
                    </TouchableOpacity>
                </View>
            </View>

            {!liveControlsReady && (
                <Text className="text-slate-400 text-[11px] mt-2">
                    {t('tour.previewHint')}
                    {ttsService.isSupported() ? t('tour.previewHintListen') : ''}.
                </Text>
            )}
            {controlError && (
                <Text className="text-amber-300 text-[11px] mt-2">{controlError}</Text>
            )}
        </View>
    );
}
