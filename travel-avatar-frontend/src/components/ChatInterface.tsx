/**
 * ChatInterface Component
 * Voice-driven transcription view - User speaks, AI responds
 * User can only VIEW conversation (no text input) + Upload images
 */
import {
    Image as ImageIcon,
    MapPin,
    MessageSquare,
    Mic,
    Volume2,
    X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ScrollView,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { ttsService } from '../services/ttsService';
import { useGuideStore } from '../stores/guideStore';
import { useThemeColors } from '../stores/themeStore';
import type { Language } from '../types/messages';
import LandmarkResultCard from './LandmarkResultCard';

interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp?: Date;
    isComplete?: boolean;
    locations?: Array<{ name: string; lat: number; lng: number; desc?: string }>;
}

interface ChatInterfaceProps {
    messages?: Message[];
    isSpeaking?: boolean;
    isUploading?: boolean;
    onUploadImage?: () => void;
    onTakePhoto?: () => void;
    uploadedImage?: string | null;
    onClearImage?: () => void;
    onNavigateToMap?: (location: any) => void;
}

export default function ChatInterface({
    messages = [],
    isSpeaking = false,
    isUploading = false,
    onUploadImage,
    onTakePhoto,
    uploadedImage,
    onClearImage,
    onNavigateToMap,
}: ChatInterfaceProps) {
    const { t } = useTranslation();
    const { colors, isDark } = useThemeColors();
    const scrollViewRef = useRef<ScrollView>(null);
    const landmarkResult = useGuideStore((s) => s.landmarkResult);
    const setLandmarkResult = useGuideStore((s) => s.setLandmarkResult);

    const scrollToBottom = useCallback(() => {
        setTimeout(() => {
            scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 100);
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages, scrollToBottom]);

    return (
        <View className="flex-1" style={{ backgroundColor: 'transparent' }}>
            {/* Top Bar: Upload Button or Preview */}
            <View className="px-5 py-4" style={{ borderBottomWidth: 1, borderBottomColor: colors.border.subtle }}>
                {uploadedImage ? (
                    <View className="w-full h-36 rounded-2xl overflow-hidden relative shadow-lg">
                        <View
                            className="w-full h-full"
                            style={{
                                backgroundImage: `url(${uploadedImage})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                            } as any}
                        />
                        <View className="absolute inset-0 bg-black/40" />
                        <TouchableOpacity
                            onPress={onClearImage}
                            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/50 backdrop-blur-md items-center justify-center border border-white/20"
                        >
                            <X size={16} color="white" />
                        </TouchableOpacity>
                        <View className="absolute bottom-0 left-0 right-0 p-3 bg-black/60 backdrop-blur-sm">
                            <Text className="text-white text-xs font-medium text-center tracking-wide">Ready to analyze</Text>
                        </View>
                    </View>
                ) : (
                    <TouchableOpacity
                        onPress={onUploadImage}
                        activeOpacity={0.8}
                        className="rounded-2xl items-center justify-center border border-dashed transition-all"
                        style={{
                            height: 110,
                            borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)',
                            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.2)' : 'rgba(241, 245, 249, 0.5)',
                        }}
                    >
                        <View className="items-center justify-center p-4">
                            <View className="w-10 h-10 rounded-full bg-sky-500/10 items-center justify-center mb-2">
                                <ImageIcon size={20} color={colors.accent.primary} />
                            </View>
                            <Text style={{ color: colors.text.secondary }} className="text-xs font-semibold">
                                {t('home.addImage')}
                            </Text>
                            <Text style={{ color: colors.text.muted }} className="text-[10px] text-center mt-1">
                                {t('home.addImageHint')}
                            </Text>
                        </View>
                    </TouchableOpacity>
                )}
            </View>

            {/* M1 Landmark Recognition Result */}
            {landmarkResult && (
                <View className="px-5 pt-3">
                    <LandmarkResultCard
                        result={landmarkResult}
                        compact
                        onViewOnMap={(lm) =>
                            onNavigateToMap?.({
                                name: lm.name,
                                lat: lm.lat,
                                lng: lm.lng,
                                desc: lm.city,
                            })
                        }
                        onDismiss={() => setLandmarkResult(null)}
                    />
                </View>
            )}

            {/* Chat Container */}
            <ScrollView
                ref={scrollViewRef}
                className="flex-1 p-5"
                showsVerticalScrollIndicator={true}
                contentContainerStyle={{ paddingBottom: 20 }}
            >
                {messages.length === 0 ? (
                    <View className="flex-1 items-center justify-center py-16 px-4 opacity-70">
                        <View
                            className="w-24 h-24 rounded-3xl items-center justify-center mb-6 rotate-3"
                            style={{
                                background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.1) 0%, rgba(99, 102, 241, 0.1) 100%)',
                                borderWidth: 1,
                                borderColor: 'rgba(255,255,255,0.05)'
                            } as any}
                        >
                            <MessageSquare size={40} color={colors.accent.primary} />
                        </View>
                        <Text style={{ color: colors.text.primary }} className="text-xl font-bold mb-3 tracking-tight">
                            {t('home.readyToChat', 'Ready to Chat')}
                        </Text>
                        <Text style={{ color: colors.text.muted }} className="text-sm text-center max-w-[280px] leading-relaxed">
                            Start speaking to discuss your travel plans or verify your location details.
                        </Text>
                    </View>
                ) : (
                    messages.map((message) => (
                        <MessageBubble
                            key={message.id}
                            message={message}
                            onNavigateToMap={onNavigateToMap}
                            colors={colors}
                            isDark={isDark}
                        />
                    ))
                )}
            </ScrollView>

            {/* Status Bar */}
            <View
                className="px-5 py-4 backdrop-blur-xl"
                style={{
                    borderTopWidth: 1,
                    borderTopColor: 'rgba(255,255,255,0.05)',
                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.4)' : 'rgba(255, 255, 255, 0.8)',
                }}
            >
                {isSpeaking ? (
                    <View className="flex-row items-center justify-center space-x-2">
                        <View className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <Text className="text-emerald-400 font-bold text-sm tracking-wide">
                            Assistant is speaking...
                        </Text>
                    </View>
                ) : (
                    <View className="flex-row items-center justify-center">
                        <Mic size={16} color={colors.text.muted} />
                        <Text style={{ color: colors.text.muted }} className="text-xs font-medium ml-2 uppercase tracking-widest">
                            Listening Mode Active
                        </Text>
                    </View>
                )}
            </View>
        </View>
    );
}

// Message Bubble Component
function MessageBubble({
    message,
    onNavigateToMap,
    colors,
    isDark,
}: {
    message: Message;
    onNavigateToMap?: (location: any) => void;
    colors: any;
    isDark: boolean;
}) {
    const { i18n } = useTranslation();
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const isUser = message.role === 'user';
    const cleanText = message.content.replace(
        /^👤 You: |^🤖 AI GUIDE: |^✅ AI GUIDE: |^🤖 Assistant: |^✅ Assistant: /,
        ''
    );
    const canReplayLocal =
        !isUser && message.isComplete !== false && !isWebRTCConnected && ttsService.isSupported();

    const handleReplay = () => {
        const lang: Language =
            i18n.language === 'en' || i18n.language === 'ar' || i18n.language === 'fr'
                ? i18n.language
                : 'fr';
        ttsService.speak(cleanText, { lang });
    };

    return (
        <View
            className={`mb-6 p-4 rounded-2xl max-w-[90%] ${isUser ? 'self-end bg-blue-600' : 'self-start'}`}
            style={{
                marginLeft: isUser ? 40 : 0,
                marginRight: isUser ? 0 : 40,
                backgroundColor: isUser
                    ? '#2563eb'
                    : isDark ? 'rgba(30, 41, 59, 0.6)' : 'white',
                borderWidth: isUser ? 0 : 1,
                borderColor: isUser ? 'transparent' : 'rgba(255,255,255,0.05)',
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.1,
                shadowRadius: 4,
                elevation: 2,
            }}
        >
            <View className="flex-row items-center justify-between mb-2 opacity-80">
                <Text
                    style={{
                        color: isUser ? 'rgba(255,255,255,0.9)' : colors.accent.primary,
                        fontSize: 11,
                        letterSpacing: 1
                    }}
                    className="font-bold uppercase"
                >
                    {isUser ? 'YOU' : 'AI GUIDE'}
                </Text>
                {canReplayLocal && (
                    <TouchableOpacity onPress={handleReplay} activeOpacity={0.7} className="p-1">
                        <Volume2 size={14} color={colors.accent.primary} />
                    </TouchableOpacity>
                )}
            </View>

            <Text
                style={{
                    color: isUser ? 'white' : colors.text.primary,
                    lineHeight: 24
                }}
                className="text-[15px]"
            >
                {cleanText}
            </Text>

            {/* Location Cards */}
            {message.locations && message.locations.length > 0 && (
                <View className="mt-4 pt-4 border-t border-dashed border-white/10">
                    <Text className="text-xs font-bold mb-2 uppercase tracking-wider opacity-60" style={{ color: isUser ? 'white' : colors.text.secondary }}>
                        Suggested Locations
                    </Text>
                    {message.locations.map((loc, index) => (
                        <TouchableOpacity
                            key={index}
                            onPress={() => onNavigateToMap?.(loc)}
                            className="pf-3 rounded-xl mb-2 overflow-hidden relative group"
                            style={{
                                backgroundColor: isUser ? 'rgba(255,255,255,0.1)' : (isDark ? 'rgba(15, 23, 42, 0.4)' : 'rgba(241, 245, 249, 0.8)'),
                                padding: 12
                            }}
                            activeOpacity={0.9}
                        >
                            <View className="flex-row items-start">
                                <View className="mt-0.5 mr-3">
                                    <MapPin size={16} color={isUser ? 'white' : colors.accent.primary} />
                                </View>
                                <View className="flex-1">
                                    <Text style={{ color: isUser ? 'white' : colors.text.primary }} className="font-bold text-sm mb-0.5">{loc.name}</Text>
                                    {loc.desc && (
                                        <Text style={{ color: isUser ? 'rgba(255,255,255,0.7)' : colors.text.secondary }} className="text-xs leading-5">{loc.desc}</Text>
                                    )}
                                </View>
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>
            )}
        </View>
    );
}
