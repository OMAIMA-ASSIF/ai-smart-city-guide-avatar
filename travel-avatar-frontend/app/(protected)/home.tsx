import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
    Camera,
    Check,
    Globe,
    Image as ImageIcon,
    Loader2,
    MessageSquare,
    Square,
    StopCircle
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Animated,
    Modal,
    ScrollView,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import ChatInterface from '../../src/components/ChatInterface';
import LeafletMap from '../../src/components/LeafletMap';
import TourControlBar from '../../src/components/TourControlBar';
import WebRTCAvatarView from '../../src/components/WebRTCAvatarView';
import { useAvatarSize, useResponsive } from '../../src/hooks/useResponsive';
import { isRtlLanguage } from '../../src/i18n/i18n';
import { useGuideStore } from '../../src/stores/guideStore';
import { useHomeStore } from '../../src/stores/homeStore';
import { useThemeColors } from '../../src/stores/themeStore';
import type { Step } from '../../src/types/messages';
import { WebRTCAvatarViewRef, WebRTCConnectionState } from '../../src/types/webrtc';
import { flattenItinerarySteps, getStepVisualState } from '../../src/utils/mapGeometry';

const LANGUAGES = [
    { code: 'fr', label: 'Français', short: 'FR' },
    { code: 'en', label: 'English', short: 'EN' },
    { code: 'ar', label: 'العربية', short: 'AR' },
] as const;

export default function HomeScreen() {
    const { t } = useTranslation();
    const { language, setLanguage, isRecording, toggleRecording } = useHomeStore();
    const { colors, isDark } = useThemeColors();
    const [showLanguageModal, setShowLanguageModal] = useState(false);
    const [showImagePicker, setShowImagePicker] = useState(false);
    const [connectionState, setConnectionState] = useState<WebRTCConnectionState>('disconnected');
    const [showChat, setShowChat] = useState(false);
    const [uploadedImage, setUploadedImage] = useState<string | null>(null);
    const [uploadedImageBase64, setUploadedImageBase64] = useState<string | null>(null);
    const [webRTCMessages, setWebRTCMessages] = useState<any[]>([]);
    const [localMessages, setLocalMessages] = useState<any[]>([]);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [rightPanelTab, setRightPanelTab] = useState<'chat' | 'map'>('chat');
    const [inspectedStepIndex, setInspectedStepIndex] = useState<number | null>(null);
    const itinerary = useGuideStore((s) => s.itinerary);
    const itinerarySource = useGuideStore((s) => s.itinerarySource);
    const activeStep = useGuideStore((s) => s.activeStep);
    const completedStepIndices = useGuideStore((s) => s.completedStepIndices);
    const landmarkResult = useGuideStore((s) => s.landmarkResult);
    const geocodeLocations = useGuideStore((s) => s.geocodeLocations);
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const sendStepControlAction = useGuideStore((s) => s.sendStepControlAction);
    const sttInterim = useGuideStore((s) => s.sttInterim);
    const isAudioSpeaking = useGuideStore((s) => s.isAudioSpeaking);

    const isRtl = isRtlLanguage(language);
    const itinerarySteps = React.useMemo(
        () => (itinerary ? flattenItinerarySteps(itinerary) : []),
        [itinerary]
    );

    useEffect(() => {
        if (itinerary?.itinerary_id) {
            setRightPanelTab('map');
            setInspectedStepIndex(null);
        } else {
            setRightPanelTab('chat');
            setInspectedStepIndex(null);
        }
    }, [itinerary?.itinerary_id]);

    const handleStepSelect = async (step: Step) => {
        if (isWebRTCConnected && sendStepControlAction && itinerarySource === 'webrtc') {
            await sendStepControlAction('goto', step.index);
            return;
        }
        setInspectedStepIndex(step.index);
    };

    useEffect(() => {
        console.log('📋 webRTCMessages updated:', webRTCMessages.length, webRTCMessages);
    }, [webRTCMessages]);

    useEffect(() => {
        console.log('📋 localMessages updated:', localMessages.length, localMessages);
    }, [localMessages]);

    const messages = React.useMemo(() => {
        const combined = [...localMessages, ...webRTCMessages].sort(
            (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
        );
        console.log('📋 Combined messages:', combined.length);
        return combined;
    }, [localMessages, webRTCMessages]);

    const router = useRouter();

    const handleNavigateToMap = (location: any) => {
        router.push({
            pathname: '/map',
            params: {
                selectedLocation: JSON.stringify(location)
            }
        });
    };

    const { context } = useLocalSearchParams();

    useEffect(() => {
        if (context) {
            setShowChat(true);
        }
    }, [context]);

    const buttonScale = useRef(new Animated.Value(1)).current;
    const { isDesktop, isTablet, width, height } = useResponsive();
    const avatarSize = useAvatarSize();
    const avatarRef = useRef<WebRTCAvatarViewRef>(null);
    const currentLang = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];

    const handleLanguageSelect = (nextLang: 'fr' | 'en' | 'ar') => {
        if (nextLang === language) return;
        setLanguage(nextLang);
        if (connectionState === 'connected') {
            avatarRef.current?.disconnect();
            setTimeout(() => {
                void avatarRef.current?.connect(nextLang);
            }, 150);
        }
    };

    useEffect(() => {
        if (connectionState === 'connected' && uploadedImageBase64) {
            console.log('Connection established, sending pending image...');
            avatarRef.current?.sendImage?.(uploadedImageBase64).then(() => {
                setUploadedImageBase64(null);
            });
        }
    }, [connectionState, uploadedImageBase64]);

    useEffect(() => {
        const lastMsg = webRTCMessages[webRTCMessages.length - 1];
        if (lastMsg && lastMsg.role === 'assistant' && lastMsg.isComplete) {
            setIsUploading(false);
        }
    }, [webRTCMessages]);

    const handleStartAudio = async () => {
        Animated.sequence([
            Animated.timing(buttonScale, { toValue: 0.95, duration: 80, useNativeDriver: true }),
            Animated.timing(buttonScale, { toValue: 1, duration: 80, useNativeDriver: true }),
        ]).start();

        if (connectionState === 'disconnected' || connectionState === 'failed') {
            await avatarRef.current?.connect();
            toggleRecording();
            setShowChat(true);
        } else if (connectionState === 'connected') {
            avatarRef.current?.disconnect();
            if (isRecording) toggleRecording();
            setShowChat(false);
        }
    };

    const handleConnectionChange = (state: WebRTCConnectionState) => {
        setConnectionState(state);
        if (state === 'disconnected') {
            if (isRecording) toggleRecording();
            setLocalMessages([]);
            setIsUploading(false);
        }
        if (state === 'connected') setShowChat(true);
    };

    const handlePickImage = async () => {
        if (isUploading) {
            console.warn('Upload already in progress, please wait...');
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            aspect: [4, 3],
            quality: 0.5,
            base64: true,
        });

        if (!result.canceled && result.assets[0]) {
            setShowImagePicker(false);

            if (connectionState === 'connected' && result.assets[0].base64) {
                setIsUploading(true);
                setLocalMessages(prev => [...prev, {
                    id: Date.now().toString(),
                    role: 'user',
                    content: `📷 ${t('home.uploadingImage', 'Uploading image...')}`,
                    timestamp: new Date(),
                }]);

                try {
                    await avatarRef.current?.sendImage?.(result.assets[0].base64);
                    setLocalMessages(prev => {
                        const updated = [...prev];
                        if (updated.length > 0) {
                            updated[updated.length - 1] = {
                                ...updated[updated.length - 1],
                                content: `📷 ${t('home.imageUploaded', 'Image uploaded - waiting for response...')}`,
                            };
                        }
                        return updated;
                    });
                } catch (e) {
                    console.error('Image upload failed:', e);
                    setIsUploading(false);
                }
            }
        }
    };

    const handleTakePhoto = async () => {
        if (isUploading) {
            console.warn('Upload already in progress, please wait...');
            return;
        }

        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return;

        const result = await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect: [4, 3],
            quality: 0.5,
            base64: true,
        });

        if (!result.canceled && result.assets[0]) {
            setShowImagePicker(false);

            if (connectionState === 'connected' && result.assets[0].base64) {
                setIsUploading(true);
                setLocalMessages(prev => [...prev, {
                    id: Date.now().toString(),
                    role: 'user',
                    content: `📷 ${t('home.uploadingPhoto', 'Uploading photo...')}`,
                    timestamp: new Date(),
                }]);

                try {
                    await avatarRef.current?.sendImage?.(result.assets[0].base64);
                    setLocalMessages(prev => {
                        const updated = [...prev];
                        if (updated.length > 0) {
                            updated[updated.length - 1] = {
                                ...updated[updated.length - 1],
                                content: `📷 ${t('home.photoUploaded', 'Photo uploaded - waiting for response...')}`,
                            };
                        }
                        return updated;
                    });
                } catch (e) {
                    console.error('Photo upload failed:', e);
                    setIsUploading(false);
                }
            }
        }
    };

    const isConnecting = connectionState === 'connecting';
    const isConnected = connectionState === 'connected';
    const showStop = isConnected || isRecording;
    const activeSpeaking = isSpeaking || isAudioSpeaking;
    const latestAssistantMessage = [...messages]
        .reverse()
        .find((m) => m.role === 'assistant');
    const liveSubtitleText = sttInterim.trim()
        ? sttInterim.trim()
        : latestAssistantMessage &&
            (latestAssistantMessage.isComplete === false || activeSpeaking)
            ? latestAssistantMessage.content
                  .replace(/^🤖 AI GUIDE: |^✅ AI GUIDE: |^🤖 Assistant: |^✅ Assistant: /, '')
                  .trim()
            : '';
    const isUserSubtitle = sttInterim.trim().length > 0;

    const renderItineraryMapView = (mapHeight: number | string) => (
        <View className="flex-1 p-3 gap-2.5">
            <View
                style={
                    typeof mapHeight === 'string'
                        ? { flex: 1, minHeight: 200, borderRadius: 20, overflow: 'hidden' }
                        : { height: mapHeight, borderRadius: 20, overflow: 'hidden' }
                }
            >
                <LeafletMap
                    height={mapHeight}
                    itinerary={itinerary}
                    activeStep={activeStep}
                    completedStepIndices={completedStepIndices}
                    inspectedStepIndex={inspectedStepIndex}
                    landmarkResult={landmarkResult}
                    geocodeLocations={geocodeLocations}
                    onStepClick={(step) => void handleStepSelect(step)}
                />
            </View>
            {itinerarySteps.length > 0 && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ flexGrow: 0 }}
                    contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                >
                    {itinerarySteps.map(({ step, color }) => {
                        const baseState = getStepVisualState(
                            step.index,
                            activeStep,
                            completedStepIndices
                        );
                        const isActive =
                            baseState === 'active' || inspectedStepIndex === step.index;
                        const isCompleted = baseState === 'completed';

                        return (
                            <TouchableOpacity
                                key={`home-step-${step.index}`}
                                onPress={() => void handleStepSelect(step)}
                                activeOpacity={0.8}
                                className="flex-row items-center px-2.5 py-1.5 rounded-xl border"
                                style={{
                                    maxWidth: 190,
                                    backgroundColor: isActive
                                        ? 'rgba(30, 41, 59, 0.95)'
                                        : 'rgba(15, 23, 42, 0.7)',
                                    borderColor: isActive
                                        ? color
                                        : isCompleted
                                            ? 'rgba(16, 185, 129, 0.45)'
                                            : 'rgba(255, 255, 255, 0.1)',
                                }}
                            >
                                <View
                                    className="w-5 h-5 rounded-full items-center justify-center mr-1.5"
                                    style={{
                                        backgroundColor: isCompleted
                                            ? '#10b981'
                                            : isActive
                                                ? color
                                                : 'rgba(30, 41, 59, 0.9)',
                                        borderWidth: isActive ? 1.5 : 1,
                                        borderColor: isActive ? '#ffffff' : color,
                                    }}
                                >
                                    {isCompleted && !isActive ? (
                                        <Check size={11} color="#ffffff" />
                                    ) : (
                                        <Text className="text-[10px] font-bold text-white">
                                            {step.index + 1}
                                        </Text>
                                    )}
                                </View>
                                <Text
                                    className="text-xs font-medium text-slate-100"
                                    numberOfLines={1}
                                    style={{ maxWidth: 135 }}
                                >
                                    {step.poi.name}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            )}
            {liveSubtitleText.length > 0 && (
                <View
                    className="px-3 py-2 rounded-xl border"
                    style={{
                        backgroundColor: isUserSubtitle
                            ? 'rgba(37, 99, 235, 0.16)'
                            : 'rgba(15, 23, 42, 0.8)',
                        borderColor: isUserSubtitle
                            ? 'rgba(59, 130, 246, 0.35)'
                            : 'rgba(16, 185, 129, 0.3)',
                    }}
                >
                    <Text
                        className="text-[10px] font-bold uppercase tracking-wider mb-0.5"
                        style={{ color: isUserSubtitle ? '#93c5fd' : '#34d399' }}
                    >
                        {isUserSubtitle
                            ? t('chat.subtitleYou', 'You (live)')
                            : t('chat.subtitleGuide', 'Guide (live)')}
                    </Text>
                    <Text
                        className="text-xs leading-4"
                        style={{ color: colors.text.primary }}
                        numberOfLines={2}
                    >
                        {liveSubtitleText}
                    </Text>
                </View>
            )}
            <TourControlBar inspectedStepIndex={inspectedStepIndex} />
        </View>
    );

    // =========================================================================
    // DESKTOP LAYOUT
    // =========================================================================
    if (isDesktop) {
        const hasRightPanel = Boolean(showChat || itinerary);
        const sidebarW = width >= 1280 ? 288 : 256;
        const rightPanelW = hasRightPanel ? (width >= 1280 ? 400 : 350) : 0;
        const availW = Math.max(260, width - sidebarW - rightPanelW - 64);
        const availH = Math.max(260, height - 220);
        const desktopAvatarSize = Math.min(500, Math.floor(Math.min(availW, availH)));

        return (
            <View className="flex-1 overflow-hidden" style={{ backgroundColor: colors.bg.primary }}>
                {/* Premium Background */}
                <View className="absolute inset-0 pointer-events-none">
                    <View
                        className="absolute top-[-20%] left-[20%] w-[1000px] h-[1000px] rounded-full blur-[150px]"
                        style={{ backgroundColor: isDark ? '#2563eb' : '#3b82f6', opacity: isDark ? 0.1 : 0.05 }}
                    />
                    <View
                        className="absolute bottom-[-20%] right-[10%] w-[800px] h-[800px] rounded-full blur-[150px]"
                        style={{ backgroundColor: isDark ? '#7c3aed' : '#8b5cf6', opacity: isDark ? 0.05 : 0.03 }}
                    />
                </View>

                {/* Main Container */}
                <View className="flex-1 flex-row relative z-10" style={{ height: '100%' }}>
                    {/* Left Panel - Avatar */}
                    <View className="flex-1 items-center justify-center p-5" style={{ minWidth: 0 }}>
                        {/* Status Bar */}
                        <View
                            className="w-full max-w-2xl flex-row items-center justify-between mb-4 px-5 py-2.5 rounded-full backdrop-blur-md"
                            style={{
                                backgroundColor: isDark ? 'rgba(15, 23, 42, 0.4)' : 'rgba(255, 255, 255, 0.6)',
                                borderColor: colors.border.subtle
                            }}
                        >
                            <View className="flex-row items-center">
                                <View
                                    className={`w-2.5 h-2.5 rounded-full mr-3`}
                                    style={{
                                        backgroundColor: isConnected ? '#34d399' : colors.text.muted,
                                        boxShadow: isConnected ? '0 0 10px rgba(52,211,153,0.5)' : undefined
                                    }}
                                />
                                <Text
                                    className="font-medium tracking-wide text-sm uppercase"
                                    style={{ color: colors.text.secondary }}
                                >
                                    {isConnected ? t('home.conversationActive') : t('home.readyToStart')}
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => setShowLanguageModal(true)}
                                className="flex-row items-center px-4 py-1.5 rounded-full hover:bg-slate-700/50 transition-colors"
                                style={{
                                    backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(255, 255, 255, 0.8)',
                                    borderColor: colors.border.subtle,
                                    borderWidth: 1
                                }}
                            >
                                <Globe size={14} color={colors.accent.primary} style={{ marginRight: 8 }} />
                                <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '700' }}>{currentLang.short}</Text>
                            </TouchableOpacity>
                        </View>

                        {/* Avatar Frame */}
                        <View
                            className="relative rounded-[2.5rem] overflow-hidden"
                            style={{
                                borderColor: colors.border.subtle,
                                borderWidth: 1,
                                boxShadow: `0 0 100px ${isDark ? 'rgba(14, 165, 233, 0.15)' : 'rgba(14, 165, 233, 0.1)'}`,
                                background: isDark
                                    ? 'linear-gradient(180deg, rgba(30, 41, 59, 0.3) 0%, rgba(15, 23, 42, 0.3) 100%)'
                                    : 'linear-gradient(180deg, rgba(255, 255, 255, 0.4) 0%, rgba(241, 245, 249, 0.4) 100%)',
                            } as any}
                        >
                            <WebRTCAvatarView
                                ref={avatarRef}
                                width={desktopAvatarSize}
                                height={desktopAvatarSize}
                                mapSide={isRtl ? 'left' : 'right'}
                                onConnectionChange={handleConnectionChange}
                                onMessagesChange={setWebRTCMessages}
                                onSpeakingChange={setIsSpeaking}
                            />

                            {/* Overlay Gradient at bottom for better integration */}
                            <View
                                className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                                style={{
                                    background: isDark
                                        ? 'linear-gradient(to top, rgba(2, 6, 23, 0.7) 0%, transparent 100%)'
                                        : 'linear-gradient(to top, #ffffff 0%, transparent 100%)'
                                } as any}
                            />
                        </View>

                        {/* Controls */}
                        <View className="mt-5 items-center">
                            <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
                                <TouchableOpacity
                                    onPress={handleStartAudio}
                                    disabled={isConnecting}
                                    activeOpacity={0.9}
                                    className="flex-row items-center px-9 py-4 rounded-2xl group relative overflow-hidden"
                                    style={[
                                        {
                                            backgroundColor: showStop
                                                ? 'rgba(239, 68, 68, 0.1)'
                                                : isConnecting
                                                    ? 'rgba(30, 41, 59, 0.5)'
                                                    : 'rgba(14, 165, 233, 0.1)',
                                            borderWidth: 1,
                                            borderColor: showStop ? 'rgba(239, 68, 68, 0.3)' : isConnecting ? 'rgba(148, 163, 184, 0.2)' : 'rgba(14, 165, 233, 0.3)',
                                            boxShadow: showStop ? '0 0 30px rgba(239, 68, 68, 0.1)' : '0 0 30px rgba(14, 165, 233, 0.1)'
                                        },
                                    ]}
                                >
                                    <View className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                                    {isConnecting ? (
                                        <Loader2 size={24} color={colors.text.muted} className="animate-spin" />
                                    ) : showStop ? (
                                        <StopCircle size={24} color={colors.status.error} />
                                    ) : (
                                        <MessageSquare size={24} color={colors.accent.primary} />
                                    )}
                                    <Text
                                        className="text-lg font-bold ml-4 tracking-wide"
                                        style={{ color: showStop ? colors.status.error : isConnecting ? colors.text.muted : colors.accent.primary }}
                                    >
                                        {isConnecting ? t('home.connecting') : showStop ? t('home.end') : t('home.startDiscussion')}
                                    </Text>
                                </TouchableOpacity>
                            </Animated.View>
                        </View>
                    </View>

                    {/* Right Panel - Chat Panel (or synchronized Map when an itinerary is active) */}
                    {hasRightPanel && (
                        <View
                            className="relative shrink-0"
                            style={{
                                width: rightPanelW,
                                height: '100%',
                                overflow: 'hidden',
                                borderLeftWidth: 1,
                                borderLeftColor: colors.border.subtle,
                                backgroundColor: isDark ? 'rgba(6, 12, 32, 0.65)' : 'rgba(255, 255, 255, 0.65)',
                                backdropFilter: 'blur(20px)',
                            } as any}
                        >
                            {itinerary && (
                                <View className="flex-row p-2 gap-2 border-b border-white/10">
                                    {(['chat', 'map'] as const).map((tab) => (
                                        <TouchableOpacity
                                            key={tab}
                                            onPress={() => setRightPanelTab(tab)}
                                            className="flex-1 py-2 rounded-xl items-center"
                                            style={{
                                                backgroundColor:
                                                    rightPanelTab === tab
                                                        ? 'rgba(14, 165, 233, 0.22)'
                                                        : 'rgba(30, 41, 59, 0.4)',
                                            }}
                                        >
                                            <Text
                                                className="text-xs font-bold uppercase tracking-wider"
                                                style={{
                                                    color: rightPanelTab === tab ? '#e0f2fe' : '#94a3b8',
                                                }}
                                            >
                                                {tab === 'chat'
                                                    ? t('home.chat', 'Chat')
                                                    : t('home.map', 'Map')}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            )}
                            {rightPanelTab === 'map' && itinerary ? (
                                renderItineraryMapView('100%')
                            ) : (
                                <ChatInterface
                                    messages={messages}
                                    isSpeaking={isSpeaking}
                                    isUploading={isUploading}
                                    onUploadImage={handlePickImage}
                                    onTakePhoto={handleTakePhoto}
                                    uploadedImage={uploadedImage}
                                    onClearImage={() => setUploadedImage(null)}
                                    onNavigateToMap={handleNavigateToMap}
                                />
                            )}
                        </View>
                    )}
                </View>

                <LanguageModal
                    visible={showLanguageModal}
                    onClose={() => setShowLanguageModal(false)}
                    language={language}
                    setLanguage={handleLanguageSelect}
                    width={width}
                    colors={colors}
                    isDark={isDark}
                />

                <Modal
                    visible={showImagePicker}
                    transparent
                    animationType="fade"
                    onRequestClose={() => setShowImagePicker(false)}
                >
                    <TouchableOpacity
                        className="flex-1 items-center justify-center p-4 backdrop-blur-sm"
                        style={{ backgroundColor: isDark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.8)' }}
                        activeOpacity={1}
                        onPress={() => setShowImagePicker(false)}
                    >
                        <View
                            className="w-full max-w-sm p-6 rounded-3xl shadow-2xl"
                            style={{
                                backgroundColor: colors.bg.secondary,
                                borderColor: colors.border.default,
                                borderWidth: 1
                            }}
                        >
                            <Text className="text-xl font-bold mb-6 text-center" style={{ color: colors.text.primary }}>
                                {t('home.addImage')}
                            </Text>

                            <TouchableOpacity
                                onPress={handlePickImage}
                                className="flex-row items-center p-5 rounded-2xl mb-3 transition-colors"
                                style={{
                                    backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 1)',
                                    borderColor: colors.border.subtle,
                                    borderWidth: 1
                                }}
                            >
                                <View className="w-12 h-12 rounded-xl items-center justify-center mr-4" style={{ backgroundColor: isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(59, 130, 246, 0.1)' }}>
                                    <ImageIcon size={24} color={colors.accent.primary} />
                                </View>
                                <View>
                                    <Text className="font-semibold text-lg" style={{ color: colors.text.primary }}>{t('home.gallery')}</Text>
                                    <Text className="text-xs mt-0.5" style={{ color: colors.text.secondary }}>{t('home.galleryHint')}</Text>
                                </View>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={handleTakePhoto}
                                className="flex-row items-center p-5 rounded-2xl transition-colors"
                                style={{
                                    backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 1)',
                                    borderColor: colors.border.subtle,
                                    borderWidth: 1
                                }}
                            >
                                <View className="w-12 h-12 rounded-xl bg-purple-500/10 items-center justify-center mr-4" style={{ backgroundColor: isDark ? 'rgba(168, 85, 247, 0.1)' : 'rgba(168, 85, 247, 0.1)' }}>
                                    <Camera size={24} color="#a855f7" />
                                </View>
                                <View>
                                    <Text className="font-semibold text-lg" style={{ color: colors.text.primary }}>{t('home.camera')}</Text>
                                    <Text className="text-xs mt-0.5" style={{ color: colors.text.secondary }}>{t('home.cameraHint')}</Text>
                                </View>
                            </TouchableOpacity>
                        </View>
                    </TouchableOpacity>
                </Modal>
            </View>
        );
    }

    // =========================================================================
    // MOBILE / TABLET LAYOUT
    // =========================================================================
    const hasMobilePanel = Boolean(showChat || itinerary);
    const avatarHeight = hasMobilePanel ? (isTablet ? 260 : 210) : avatarSize.height;
    const avatarWidth = hasMobilePanel ? (isTablet ? 260 : 210) : avatarSize.width;

    return (
        <View className="flex-1" style={{ backgroundColor: colors.bg.primary }}>
            <View className="absolute inset-0 overflow-hidden pointer-events-none">
                <View
                    className="absolute top-[10%] left-[-20%] w-[300px] h-[300px] rounded-full blur-[80px]"
                    style={{ backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : 'rgba(59, 130, 246, 0.1)' }}
                />
                <View
                    className="absolute bottom-[20%] right-[-10%] w-[250px] h-[250px] rounded-full blur-[80px]"
                    style={{ backgroundColor: isDark ? 'rgba(124, 58, 237, 0.1)' : 'rgba(139, 92, 246, 0.1)' }}
                />
            </View>

            <View className="flex-1 flex-col z-10">
                {!hasMobilePanel && (
                    <View className="absolute top-14 left-0 right-0 z-50 flex-row items-center justify-between px-6 pointer-events-none">
                        <View className="pointer-events-auto">
                            <TouchableOpacity
                                onPress={() => setShowLanguageModal(true)}
                                className="flex-row items-center px-4 py-2 rounded-full backdrop-blur-md shadow-sm"
                                style={{
                                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.6)' : 'rgba(255, 255, 255, 0.8)',
                                    borderColor: colors.border.subtle,
                                    borderWidth: 1,
                                }}
                            >
                                <Globe size={14} color={colors.accent.primary} style={{ marginRight: 6 }} />
                                <Text className="text-xs font-bold" style={{ color: colors.text.primary }}>{currentLang.short}</Text>
                            </TouchableOpacity>
                        </View>

                        <View className="pointer-events-auto">

                            <TouchableOpacity
                                onPress={() => setShowImagePicker(true)}
                                className="p-2.5 rounded-full backdrop-blur-md"
                                style={{
                                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.6)' : 'rgba(255, 255, 255, 0.6)',
                                    borderColor: colors.border.subtle,
                                    borderWidth: 1
                                }}
                            >
                                <Camera size={18} color={colors.accent.primary} />
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                <View
                    className={`items-center justify-center transition-all duration-500 ease-in-out ${hasMobilePanel ? 'pt-12 pb-6' : 'flex-1'}`}
                    style={{ minHeight: hasMobilePanel ? (isTablet ? 290 : 250) : undefined }}
                >
                    <View
                        className="rounded-[2.5rem] overflow-hidden"
                        style={{
                            borderColor: colors.border.subtle,
                            borderWidth: 1,
                            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.3)' : 'rgba(255, 255, 255, 0.3)',
                            shadowColor: colors.accent.primary,
                            shadowOffset: { width: 0, height: 0 },
                            shadowOpacity: 0.2,
                            shadowRadius: 40,
                            elevation: 10,
                        }}
                    >
                        <WebRTCAvatarView
                            ref={avatarRef}
                            width={avatarWidth}
                            height={avatarHeight}
                            onConnectionChange={handleConnectionChange}
                            onMessagesChange={setWebRTCMessages}
                            onSpeakingChange={setIsSpeaking}
                        />
                    </View>

                    {!hasMobilePanel && (
                        <Text
                            className="text-sm font-medium mt-8 text-center tracking-wide uppercase"
                            style={{ color: colors.text.muted }}
                        >
                            {isConnected ? t('home.inConversation') : t('home.yourAiGuide')}
                        </Text>
                    )}
                </View>

                {hasMobilePanel ? (
                    <View
                        className="flex-1 overflow-hidden backdrop-blur-xl rounded-t-[2.5rem]"
                        style={{
                            marginTop: -20,
                            backgroundColor: isDark ? 'rgba(2, 6, 23, 0.95)' : 'rgba(255, 255, 255, 0.95)',
                            borderTopWidth: 1,
                            borderColor: colors.border.subtle,
                            shadowColor: '#000',
                            shadowOffset: { width: 0, height: -10 },
                            shadowOpacity: 0.2,
                            shadowRadius: 20,
                            elevation: 20,
                            paddingBottom: 90,
                        }}
                    >
                        <View className="w-full items-center pt-3 pb-1">
                            <View
                                className="w-12 h-1.5 rounded-full"
                                style={{ backgroundColor: colors.border.default, opacity: 0.5 }}
                            />
                        </View>
                        {itinerary && (
                            <View
                                className="flex-row px-3 py-2 gap-2 border-b border-white/10"
                                style={showStop ? { paddingEnd: 92 } : undefined}
                            >
                                {(['chat', 'map'] as const).map((tab) => (
                                    <TouchableOpacity
                                        key={tab}
                                        onPress={() => setRightPanelTab(tab)}
                                        className="flex-1 py-2 rounded-xl items-center"
                                        style={{
                                            backgroundColor:
                                                rightPanelTab === tab
                                                    ? 'rgba(14, 165, 233, 0.22)'
                                                    : 'rgba(30, 41, 59, 0.4)',
                                        }}
                                    >
                                        <Text
                                            className="text-xs font-bold uppercase tracking-wider"
                                            style={{
                                                color: rightPanelTab === tab ? '#e0f2fe' : '#94a3b8',
                                            }}
                                        >
                                            {tab === 'chat'
                                                ? t('home.chat', 'Chat')
                                                : t('home.map', 'Map')}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                        {rightPanelTab === 'map' && itinerary ? (
                            renderItineraryMapView(220)
                        ) : (
                            <ChatInterface
                                messages={messages}
                                isSpeaking={isSpeaking}
                                isUploading={isUploading}
                                onUploadImage={handlePickImage}
                                onTakePhoto={handleTakePhoto}
                                onNavigateToMap={handleNavigateToMap}
                            />
                        )}

                        {/* Stop Button - Top Right (only while connected/recording) */}
                        {showStop && (
                            <TouchableOpacity
                                onPress={handleStartAudio}
                                activeOpacity={0.8}
                                className="absolute top-5 right-4 flex-row items-center px-3 py-1.5 rounded-full z-50 backdrop-blur-md"
                                style={{
                                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                    borderWidth: 1,
                                    borderColor: 'rgba(239, 68, 68, 0.3)',
                                    shadowColor: colors.status.error,
                                    shadowOffset: { width: 0, height: 2 },
                                    shadowOpacity: 0.2,
                                    shadowRadius: 4,
                                    elevation: 4,
                                }}
                            >
                                <Square size={12} color={colors.status.error} />
                                <Text
                                    className="text-[10px] font-bold ml-1.5 uppercase tracking-wider"
                                    style={{ color: colors.status.error }}
                                >
                                    {t('home.stop')}
                                </Text>
                            </TouchableOpacity>
                        )}
                    </View>
                ) : (
                    <View className="items-center pb-32">
                        <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
                            <TouchableOpacity
                                onPress={handleStartAudio}
                                disabled={isConnecting}
                                activeOpacity={0.9}
                                style={[
                                    {
                                        width: isTablet ? 180 : 160,
                                        height: 64,
                                        borderRadius: 32,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        borderWidth: 1,
                                        borderColor: showStop ? 'rgba(239, 68, 68, 0.4)' : isConnecting ? 'rgba(148, 163, 184, 0.2)' : 'rgba(14, 165, 233, 0.4)',
                                        backgroundColor: showStop
                                            ? 'rgba(239, 68, 68, 0.15)'
                                            : isConnecting
                                                ? 'rgba(30, 41, 59, 0.8)'
                                                : colors.bg.elevated,
                                    },
                                    {
                                        shadowColor: showStop ? colors.status.error : colors.accent.primary,
                                        shadowOffset: { width: 0, height: 8 },
                                        shadowOpacity: isConnecting ? 0.1 : 0.25,
                                        shadowRadius: 16,
                                        elevation: 8,
                                    },
                                ]}
                            >
                                {isConnecting ? (
                                    <Loader2 size={20} color={colors.text.muted} className="animate-spin" />
                                ) : showStop ? (
                                    <Square size={20} color={colors.status.error} />
                                ) : (
                                    <MessageSquare size={20} color={colors.accent.primary} />
                                )}
                                <Text
                                    className="text-xs font-bold ml-3 tracking-widest uppercase"
                                    style={{ color: showStop ? colors.status.error : colors.text.primary }}
                                >
                                    {isConnecting ? t('home.connectionLabel') : showStop ? t('home.stop') : t('home.startDiscussion')}
                                </Text>
                            </TouchableOpacity>
                        </Animated.View>
                    </View>
                )}
            </View>

            <LanguageModal
                visible={showLanguageModal}
                onClose={() => setShowLanguageModal(false)}
                language={language}
                setLanguage={handleLanguageSelect}
                width={width}
                colors={colors}
                isDark={isDark}
            />

            <Modal
                visible={showImagePicker}
                transparent
                animationType="fade"
                onRequestClose={() => setShowImagePicker(false)}
            >
                <TouchableOpacity
                    className="flex-1 items-center justify-center p-4 backdrop-blur-sm"
                    style={{ backgroundColor: isDark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.8)' }}
                    activeOpacity={1}
                    onPress={() => setShowImagePicker(false)}
                >
                    <View
                        className="w-full max-w-sm p-6 rounded-3xl shadow-2xl"
                        style={{
                            backgroundColor: colors.bg.secondary,
                            borderColor: colors.border.default,
                            borderWidth: 1
                        }}
                    >
                        <Text className="text-xl font-bold mb-6 text-center" style={{ color: colors.text.primary }}>
                            {t('home.addImage')}
                        </Text>

                        <TouchableOpacity
                            onPress={handlePickImage}
                            className="flex-row items-center p-5 rounded-2xl mb-3 transition-colors"
                            style={{
                                backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 1)',
                                borderColor: colors.border.subtle,
                                borderWidth: 1
                            }}
                        >
                            <View className="w-12 h-12 rounded-xl items-center justify-center mr-4" style={{ backgroundColor: isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(59, 130, 246, 0.1)' }}>
                                <ImageIcon size={24} color={colors.accent.primary} />
                            </View>
                            <View>
                                <Text className="font-semibold text-lg" style={{ color: colors.text.primary }}>{t('home.gallery')}</Text>
                                <Text className="text-xs mt-0.5" style={{ color: colors.text.secondary }}>{t('home.galleryHint')}</Text>
                            </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={handleTakePhoto}
                            className="flex-row items-center p-5 rounded-2xl transition-colors"
                            style={{
                                backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 1)',
                                borderColor: colors.border.subtle,
                                borderWidth: 1
                            }}
                        >
                            <View className="w-12 h-12 rounded-xl bg-purple-500/10 items-center justify-center mr-4" style={{ backgroundColor: isDark ? 'rgba(168, 85, 247, 0.1)' : 'rgba(168, 85, 247, 0.1)' }}>
                                <Camera size={24} color="#a855f7" />
                            </View>
                            <View>
                                <Text className="font-semibold text-lg" style={{ color: colors.text.primary }}>{t('home.camera')}</Text>
                                <Text className="text-xs mt-0.5" style={{ color: colors.text.secondary }}>{t('home.cameraHint')}</Text>
                            </View>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>
        </View >
    );
}

function LanguageModal({ visible, onClose, language, setLanguage, width, colors, isDark }: {
    visible: boolean;
    onClose: () => void;
    language: string;
    setLanguage: (lang: 'fr' | 'en' | 'ar') => void;
    width: number;
    colors: any;
    isDark: boolean;
}) {
    const { t } = useTranslation();

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <TouchableOpacity
                className="flex-1 items-center justify-center backdrop-blur-sm"
                style={{ backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.6)' }}
                activeOpacity={1}
                onPress={onClose}
            >
                <View
                    className="p-6 rounded-3xl shadow-2xl"
                    style={{
                        width: Math.min(width - 48, 320),
                        backgroundColor: colors.bg.secondary,
                        borderColor: colors.border.default,
                        borderWidth: 1
                    }}
                >
                    <Text className="text-lg font-bold mb-5 text-center tracking-wide" style={{ color: colors.text.primary }}>
                        {t('home.chooseLanguage')}
                    </Text>
                    {LANGUAGES.map((lang, i) => (
                        <TouchableOpacity
                            key={lang.code}
                            onPress={() => {
                                setLanguage(lang.code);
                                onClose();
                            }}
                            className={`flex-row items-center py-4 px-5 rounded-2xl ${i < LANGUAGES.length - 1 ? 'mb-2' : ''}`}
                            style={{
                                backgroundColor: language === lang.code ? colors.accent.primary : (isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 1)'),
                            }}
                            activeOpacity={0.8}
                        >
                            <Globe size={20} color={language === lang.code ? 'white' : colors.text.muted} style={{ marginRight: 12 }} />
                            <Text
                                className={`flex-1 text-base font-semibold`}
                                style={{ color: language === lang.code ? 'white' : colors.text.secondary }}
                            >
                                {lang.label}
                            </Text>
                            {language === lang.code && (
                                <View className="w-2 h-2 rounded-full bg-white shadow-lg" />
                            )}
                        </TouchableOpacity>
                    ))}
                </View>
            </TouchableOpacity>
        </Modal>
    );
}
