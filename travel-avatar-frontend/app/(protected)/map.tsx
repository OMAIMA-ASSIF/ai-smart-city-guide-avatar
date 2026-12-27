import { useLocalSearchParams, useRouter } from 'expo-router';
import {
    Compass,
    MapPin,
    Search,
    X
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import LeafletMap, { MapDestination, MOROCCO_DESTINATIONS } from '../../src/components/LeafletMap';
import { useResponsive } from '../../src/hooks/useResponsive';
import { useThemeColors } from '../../src/stores/themeStore';

export default function MapScreen() {
    const { t } = useTranslation();
    const router = useRouter();
    const { selectedLocation } = useLocalSearchParams();
    const { colors, isDark } = useThemeColors();

    const { isDesktop, isTablet } = useResponsive();
    const [selectedDestination, setSelectedDestination] = useState<MapDestination | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchFocused, setIsSearchFocused] = useState(false);

    const specificLocation = useMemo(() => {
        if (!selectedLocation) return null;
        try {
            const loc = JSON.parse(selectedLocation as string);
            return {
                id: 'custom-' + Date.now(),
                name: loc.name,
                lat: loc.lat,
                lng: loc.lng,
                desc: loc.desc || '',
                color: '#f59e0b',
                icon: 'location'
            };
        } catch (e) {
            console.error("Failed to parse location", e);
            return null;
        }
    }, [selectedLocation]);

    useEffect(() => {
        if (specificLocation) {
            setSelectedDestination(specificLocation);
        }
    }, [specificLocation]);

    const destinationsSource = specificLocation ? [specificLocation] : MOROCCO_DESTINATIONS;

    const filteredDestinations = destinationsSource.filter(dest =>
        dest.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const handleMarkerClick = (dest: MapDestination) => {
        setSelectedDestination(dest);
    };

    const handleDestinationClick = (dest: MapDestination) => {
        setSelectedDestination(dest);
    };

    if (isDesktop) {
        return (
            <View className="flex-1 overflow-hidden" style={{ backgroundColor: '#020617' }}>
                {/* Premium Background */}
                <View className="absolute inset-0 pointer-events-none">
                    <View className="absolute top-[-20%] right-[-10%] w-[1000px] h-[1000px] rounded-full opacity-10 bg-indigo-600 blur-[150px]" />
                    <View className="absolute bottom-[-20%] left-[-10%] w-[800px] h-[800px] rounded-full opacity-5 bg-sky-600 blur-[150px]" />
                </View>

                <View
                    className="flex-1 flex-row relative z-10"
                    style={{ marginLeft: 240 }}
                >
                    <View className="flex-1 p-6 flex-col">
                        <View className="flex-row items-center justify-between mb-6 z-20">
                            <View className="flex-row items-center">
                                <View
                                    className="w-12 h-12 rounded-2xl items-center justify-center mr-4"
                                    style={{
                                        background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
                                        boxShadow: '0 8px 20px rgba(14, 165, 233, 0.3)',
                                    } as any}
                                >
                                    <Compass size={24} color="white" />
                                </View>
                                <View>
                                    <Text className="text-white text-2xl font-bold tracking-tight">{t('nav.explore')}</Text>
                                    <Text className="text-slate-400 text-sm mt-0.5 font-medium">
                                        {selectedDestination
                                            ? `${selectedDestination.name} ${t('map.selected')}`
                                            : `${filteredDestinations.length} ${t('map.availableDestinations')}`}
                                    </Text>
                                </View>
                            </View>

                            <View
                                className="flex-row items-center px-4 py-3 rounded-2xl w-96 transition-all duration-300"
                                style={[
                                    {
                                        backgroundColor: 'rgba(15, 23, 42, 0.6)',
                                        borderWidth: 1,
                                        borderColor: isSearchFocused ? '#38bdf8' : 'rgba(255,255,255,0.1)',
                                    },
                                    Platform.OS === 'web' ? {
                                        backdropFilter: 'blur(12px)',
                                        boxShadow: isSearchFocused ? '0 0 30px rgba(14, 165, 233, 0.15)' : 'none',
                                    } as any : {},
                                ]}
                            >
                                <Search size={20} color={isSearchFocused ? '#38bdf8' : '#94a3b8'} />
                                <TextInput
                                    value={searchQuery}
                                    onChangeText={setSearchQuery}
                                    onFocus={() => setIsSearchFocused(true)}
                                    onBlur={() => setIsSearchFocused(false)}
                                    placeholder={t('map.searchCity')}
                                    placeholderTextColor="#64748b"
                                    style={{
                                        flex: 1,
                                        marginLeft: 12,
                                        color: 'white',
                                        fontSize: 15,
                                        outlineStyle: 'none',
                                    } as any}
                                />
                                {searchQuery.length > 0 && (
                                    <TouchableOpacity onPress={() => setSearchQuery('')}>
                                        <X size={18} color="#94a3b8" />
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>

                        <View
                            className="rounded-[2rem] overflow-hidden border border-white/10 relative"
                            style={[
                                { flex: 1 },
                                Platform.OS === 'web' ? {
                                    boxShadow: '0 25px 60px rgba(0, 0, 0, 0.4), 0 0 40px rgba(14, 165, 233, 0.05)',
                                } as any : {},
                            ]}
                        >
                            <LeafletMap
                                height="100%"
                                onMarkerClick={handleMarkerClick}
                                selectedId={selectedDestination?.id}
                                destinations={destinationsSource}
                            />
                        </View>
                    </View>

                    {/* Right Sidebar - Glassmorphism */}
                    <View
                        className="w-80 py-6 pr-6 relative"
                        style={{
                            borderLeftWidth: 1,
                            borderLeftColor: 'rgba(255,255,255,0.05)',
                            backgroundColor: 'rgba(15, 23, 42, 0.4)',
                            backdropFilter: 'blur(20px)',
                        } as any}
                    >
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={{ paddingLeft: 24, paddingRight: 4 }}
                        >
                            {selectedDestination && (
                                <View
                                    className="rounded-3xl overflow-hidden mb-8 border border-white/10"
                                    style={{
                                        background: 'linear-gradient(145deg, rgba(30, 41, 59, 0.4) 0%, rgba(15, 23, 42, 0.4) 100%)',
                                        boxShadow: `0 10px 40px -10px ${selectedDestination.color}30`,
                                    } as any}
                                >
                                    <View
                                        style={{
                                            height: 4,
                                            background: `linear-gradient(90deg, ${selectedDestination.color}, ${selectedDestination.color}80)`,
                                        } as any}
                                    />
                                    <View className="p-5">
                                        <View className="flex-row items-center mb-4">
                                            <View
                                                className="w-12 h-12 rounded-2xl items-center justify-center mr-3 shadow-lg"
                                                style={{ backgroundColor: selectedDestination.color }}
                                            >
                                                <MapPin size={24} color="white" />
                                            </View>
                                            <View className="flex-1">
                                                <Text className="text-white font-bold text-xl">{selectedDestination.name}</Text>
                                                <Text className="text-slate-400 text-xs font-medium uppercase tracking-wider">{t('map.selected')}</Text>
                                            </View>
                                        </View>

                                        <Text className="text-slate-300 text-sm leading-relaxed mb-5">
                                            {selectedDestination.desc || "Experience the magic of this destination with our AI guide."}
                                        </Text>

                                        <TouchableOpacity
                                            className="rounded-xl py-3.5 items-center flex-row justify-center group"
                                            style={{
                                                backgroundColor: selectedDestination.color,
                                                boxShadow: `0 4px 20px ${selectedDestination.color}50`,
                                            } as any}
                                            activeOpacity={0.9}
                                            onPress={() => router.push({
                                                pathname: '/(protected)/home',
                                                params: { context: selectedDestination.name }
                                            })}
                                        >
                                            <Compass size={18} color="white" className="mr-2" />
                                            <Text className="text-white font-bold text-sm tracking-wide">{t('nav.explore')}</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            )}

                            <View className="flex-row items-center justify-between mb-4 px-1">
                                <Text className="text-white font-bold text-lg tracking-tight">{t('map.destinations')}</Text>
                                <View className="bg-slate-800/50 px-2.5 py-1 rounded-md border border-white/10">
                                    <Text className="text-slate-400 text-xs font-bold">{filteredDestinations.length}</Text>
                                </View>
                            </View>

                            <View className="space-y-3">
                                {filteredDestinations.map((dest) => (
                                    <TouchableOpacity
                                        key={dest.id}
                                        onPress={() => handleDestinationClick(dest)}
                                        className="flex-row items-center p-3.5 rounded-2xl transition-all duration-200 group"
                                        style={{
                                            backgroundColor: selectedDestination?.id === dest.id
                                                ? 'rgba(255,255,255,0.08)'
                                                : 'rgba(30, 41, 59, 0.3)',
                                            borderWidth: 1,
                                            borderColor: selectedDestination?.id === dest.id
                                                ? dest.color
                                                : 'rgba(255,255,255,0.05)',
                                        }}
                                        activeOpacity={0.7}
                                    >
                                        <View
                                            className="w-10 h-10 rounded-xl items-center justify-center mr-3 transition-transform group-hover:scale-110"
                                            style={{ backgroundColor: `${dest.color}20` }}
                                        >
                                            <MapPin size={18} color={dest.color} />
                                        </View>
                                        <View className="flex-1">
                                            <Text className={`font-semibold text-base ${selectedDestination?.id === dest.id ? 'text-white' : 'text-slate-300'}`}>
                                                {dest.name}
                                            </Text>
                                            <Text className="text-slate-500 text-xs truncate" numberOfLines={1}>{dest.desc}</Text>
                                        </View>
                                        {selectedDestination?.id === dest.id && (
                                            <View
                                                className="w-2 h-2 rounded-full absolute right-4"
                                                style={{ backgroundColor: dest.color, boxShadow: `0 0 10px ${dest.color}` } as any}
                                            />
                                        )}
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </View>
        );
    }

    // Tablet & Mobile
    return (
        <View className="flex-1 bg-slate-950">
            <View className="absolute inset-0 overflow-hidden pointer-events-none">
                <View className="absolute top-[10%] left-[-20%] w-[300px] h-[300px] rounded-full bg-indigo-600/20 blur-[80px]" />
                <View className="absolute bottom-[20%] right-[-10%] w-[250px] h-[250px] rounded-full bg-sky-600/10 blur-[80px]" />
            </View>

            <ScrollView
                className="flex-1 z-10"
                contentContainerStyle={{
                    paddingBottom: 130,
                    paddingHorizontal: isTablet ? 32 : 20,
                    paddingTop: isTablet ? 40 : 60,
                }}
            >
                <View style={isTablet ? { maxWidth: 700, alignSelf: 'center', width: '100%' } : undefined}>
                    <View className="flex-row items-center justify-between mb-6">
                        <View className="flex-row items-center">
                            <View
                                className="w-12 h-12 rounded-2xl items-center justify-center mr-4 shadow-lg shadow-sky-500/20"
                                style={{
                                    background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
                                } as any}
                            >
                                <Compass size={24} color="white" />
                            </View>
                            <Text className="text-white text-2xl font-bold tracking-tight">{t('nav.explore')}</Text>
                        </View>
                    </View>

                    <View
                        className="flex-row items-center p-4 rounded-2xl mb-6 bg-slate-900/60 border border-white/10 backdrop-blur-md"
                    >
                        <Search size={20} color="#94a3b8" />
                        <TextInput
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            placeholder={t('map.search')}
                            placeholderTextColor="#64748b"
                            style={{
                                flex: 1,
                                marginLeft: 12,
                                color: 'white',
                                fontSize: 16,
                            } as any}
                        />
                    </View>

                    <View
                        className="rounded-3xl overflow-hidden mb-6 border border-white/10 bg-slate-900/30 shadow-2xl"
                        style={{ height: 320 }}
                    >
                        <LeafletMap
                            height={320}
                            onMarkerClick={handleMarkerClick}
                            selectedId={selectedDestination?.id}
                            destinations={destinationsSource}
                        />
                    </View>

                    {selectedDestination && (
                        <View
                            className="rounded-3xl p-5 mb-8 border border-white/10"
                            style={{
                                background: `linear-gradient(145deg, ${selectedDestination.color}15, rgba(30, 41, 59, 0.4))`,
                            } as any}
                        >
                            <View className="flex-row items-center">
                                <View
                                    className="w-14 h-14 rounded-2xl items-center justify-center mr-4"
                                    style={{ backgroundColor: selectedDestination.color }}
                                >
                                    <MapPin size={28} color="white" />
                                </View>
                                <View className="flex-1">
                                    <Text className="text-white font-bold text-xl">{selectedDestination.name}</Text>
                                    <Text className="text-slate-300 text-sm mt-0.5">{selectedDestination.desc || t('map.selected')}</Text>
                                </View>
                            </View>

                            <TouchableOpacity
                                className="mt-5 rounded-xl py-3.5 items-center flex-row justify-center"
                                style={{ backgroundColor: selectedDestination.color }}
                                onPress={() => router.push({
                                    pathname: '/(protected)/home',
                                    params: { context: selectedDestination.name }
                                })}
                            >
                                <Text className="text-white font-bold text-base tracking-wide">{t('nav.explore')}</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <Text className="text-white text-lg font-bold mb-4 px-1">{t('map.destinations')}</Text>
                    <View className="flex-row flex-wrap gap-3 mb-4">
                        {filteredDestinations.map((dest) => (
                            <TouchableOpacity
                                key={dest.id}
                                onPress={() => handleDestinationClick(dest)}
                                className="flex-row items-center px-4 py-3 rounded-2xl"
                                style={{
                                    backgroundColor: selectedDestination?.id === dest.id
                                        ? `${dest.color}20`
                                        : 'rgba(30, 41, 59, 0.6)',
                                    borderWidth: 1,
                                    borderColor: selectedDestination?.id === dest.id
                                        ? dest.color
                                        : 'rgba(255,255,255,0.05)',
                                }}
                                activeOpacity={0.7}
                            >
                                <View
                                    className="w-6 h-6 rounded-full items-center justify-center mr-2.5"
                                    style={{ backgroundColor: `${dest.color}30` }}
                                >
                                    <MapPin size={12} color={dest.color} />
                                </View>
                                <Text
                                    className={`font-semibold text-sm ${selectedDestination?.id === dest.id ? 'text-white' : 'text-slate-300'}`}
                                >
                                    {dest.name}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            </ScrollView>
        </View>
    );
}
