import {
    ChevronLeft,
    ChevronRight,
    Radio,
    RotateCcw,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useGuideStore } from '../stores/guideStore';
import {
    computeNavigationTargets,
    flattenItinerarySteps,
} from '../utils/mapGeometry';
import type { StepControlAction } from '../utils/webrtcMessages';

export interface TourControlBarProps {
    inspectedStepIndex?: number | null;
}

export default function TourControlBar({ inspectedStepIndex = null }: TourControlBarProps) {
    const itinerary = useGuideStore((s) => s.itinerary);
    const activeStep = useGuideStore((s) => s.activeStep);
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const sendStepControlAction = useGuideStore((s) => s.sendStepControlAction);
    const [controlError, setControlError] = useState<string | null>(null);

    if (!itinerary) return null;

    const steps = flattenItinerarySteps(itinerary);
    if (steps.length === 0) return null;

    const nav = computeNavigationTargets(itinerary, activeStep);
    const liveControlsReady = isWebRTCConnected && Boolean(sendStepControlAction);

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
            setControlError('Voice session disconnected. Connect on Home for live narration.');
            return;
        }
        const ok = await sendStepControlAction(action);
        if (!ok) {
            setControlError('Could not send command to the active voice session.');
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
                                {liveControlsReady ? 'Live tour' : 'Preview mode'}
                            </Text>
                        </View>
                        {displayedItem && (
                            <Text className="text-slate-400 text-[11px] font-semibold">
                                Stop {displayedItem.step.index + 1} / {nav.totalSteps}
                            </Text>
                        )}
                    </View>
                    <Text className="text-white font-semibold text-sm" numberOfLines={1}>
                        {displayedItem
                            ? displayedItem.step.poi.name
                            : `${nav.totalSteps} stops planned — select a stop to inspect`}
                    </Text>
                </View>

                {/* Navigation buttons */}
                <View className="flex-row items-center gap-2">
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
                        <Text className="text-slate-200 text-xs font-semibold ml-1">Prev</Text>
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
                        <Text className="text-white text-xs font-bold mr-1">Next</Text>
                        <ChevronRight size={16} color="#ffffff" />
                    </TouchableOpacity>
                </View>
            </View>

            {!liveControlsReady && (
                <Text className="text-slate-400 text-[11px] mt-2">
                    Live voice controls require an active WebRTC session on Home. Click any stop on the map or list to preview it locally.
                </Text>
            )}
            {controlError && (
                <Text className="text-amber-300 text-[11px] mt-2">{controlError}</Text>
            )}
        </View>
    );
}
