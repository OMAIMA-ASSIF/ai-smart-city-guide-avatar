import { useLocalSearchParams, useRouter } from 'expo-router';
import {
    Compass,
    MapPin,
    Route,
    Search,
    SlidersHorizontal,
    User,
    X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GuideAvatar from '../../src/components/GuideAvatar';
import ItineraryPanel from '../../src/components/ItineraryPanel';
import LandmarkResultCard from '../../src/components/LandmarkResultCard';
import LeafletMap, { MapDestination, MOROCCO_DESTINATIONS } from '../../src/components/LeafletMap';
import PreferencesModal from '../../src/components/PreferencesModal';
import TourControlBar from '../../src/components/TourControlBar';
import { useResponsive } from '../../src/hooks/useResponsive';
import { isRtlLanguage } from '../../src/i18n/i18n';
import { guideApi } from '../../src/services/guideApi';
import { useGuideStore } from '../../src/stores/guideStore';
import type { Step } from '../../src/types/messages';
import { formatCityLabel, getDayColor } from '../../src/utils/mapGeometry';

type SidebarTab = 'itinerary' | 'places';

const CATEGORY_COLORS: Record<string, string> = {
    monument: '#f59e0b',
    religious: '#8b5cf6',
    museum: '#0ea5e9',
    gallery: '#6366f1',
    garden: '#10b981',
    market: '#f97316',
    quarter: '#14b8a6',
    square: '#ec4899',
    viewpoint: '#38bdf8',
    beach: '#06b6d4',
    zoo: '#22c55e',
};

export default function MapScreen() {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const { selectedLocation } = useLocalSearchParams();
    const { isDesktop, isTablet } = useResponsive();

    // Shared guide state
    const itinerary = useGuideStore((s) => s.itinerary);
    const itinerarySource = useGuideStore((s) => s.itinerarySource);
    const activeStep = useGuideStore((s) => s.activeStep);
    const completedStepIndices = useGuideStore((s) => s.completedStepIndices);
    const landmarkResult = useGuideStore((s) => s.landmarkResult);
    const setLandmarkResult = useGuideStore((s) => s.setLandmarkResult);
    const geocodeLocations = useGuideStore((s) => s.geocodeLocations);
    const isWebRTCConnected = useGuideStore((s) => s.isWebRTCConnected);
    const sendStepControlAction = useGuideStore((s) => s.sendStepControlAction);
    const setItinerary = useGuideStore((s) => s.setItinerary);

    // Local UI state
    const [catalogDestinations, setCatalogDestinations] = useState<MapDestination[]>([]);
    const [usingFallbackCatalog, setUsingFallbackCatalog] = useState(false);
    const [selectedDestination, setSelectedDestination] = useState<MapDestination | null>(null);
    const [inspectedStepIndex, setInspectedStepIndex] = useState<number | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [sidebarTab, setSidebarTab] = useState<SidebarTab>(itinerary ? 'itinerary' : 'places');
    const [showPreferencesModal, setShowPreferencesModal] = useState(false);
    const [showGuideAvatar, setShowGuideAvatar] = useState(Boolean(itinerary));
    const [recenterTrigger, setRecenterTrigger] = useState(0);
    const [stepNotice, setStepNotice] = useState<string | null>(null);

    // Load real POIs from backend REST API; fall back gracefully to bundled destinations if offline
    useEffect(() => {
        let cancelled = false;
        guideApi
            .getPois()
            .then((pois) => {
                if (cancelled || !Array.isArray(pois) || pois.length === 0) return;
                const mapped: MapDestination[] = pois.map((poi, idx) => ({
                    id: poi.id,
                    name: poi.name,
                    lat: poi.lat,
                    lng: poi.lng,
                    desc: poi.city_id ? formatCityLabel(poi.city_id) : poi.category,
                    category: poi.category,
                    color: CATEGORY_COLORS[poi.category] || getDayColor(idx),
                }));
                setCatalogDestinations(mapped);
                setUsingFallbackCatalog(false);
            })
            .catch(() => {
                if (!cancelled) {
                    setCatalogDestinations(MOROCCO_DESTINATIONS);
                    setUsingFallbackCatalog(true);
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // Auto-switch sidebar to Itinerary when a new itinerary arrives
    useEffect(() => {
        if (itinerary) {
            setSidebarTab('itinerary');
            setShowGuideAvatar(true);
            setInspectedStepIndex(null);
            setStepNotice(null);
        }
    }, [itinerary]);

    // Deep-link location from ChatInterface
    const specificLocation = useMemo<MapDestination | null>(() => {
        if (!selectedLocation) return null;
        try {
            const loc = JSON.parse(selectedLocation as string);
            return {
                id: 'custom-' + loc.name,
                name: loc.name,
                lat: loc.lat,
                lng: loc.lng,
                desc: loc.desc || '',
                color: '#f59e0b',
                icon: 'location',
            };
        } catch (e) {
            console.error('Failed to parse location', e);
            return null;
        }
    }, [selectedLocation]);

    useEffect(() => {
        if (specificLocation) {
            setSelectedDestination(specificLocation);
            setSidebarTab('places');
        }
    }, [specificLocation]);

    const destinationsSource = specificLocation
        ? [specificLocation]
        : catalogDestinations.length > 0
            ? catalogDestinations
            : MOROCCO_DESTINATIONS;

    const filteredDestinations = destinationsSource.filter((dest) =>
        dest.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (dest.desc || '').toLowerCase().includes(searchQuery.toLowerCase())
    );

    const handleMarkerClick = (dest: MapDestination) => {
        setSelectedDestination(dest);
        setSidebarTab('places');
    };

    const handleStepSelect = async (step: Step) => {
        setStepNotice(null);
        if (isWebRTCConnected && sendStepControlAction && itinerarySource === 'webrtc') {
            const sent = await sendStepControlAction('goto', step.index);
            if (!sent) {
                setStepNotice(
                    t(
                        'map.stepControlError',
                        'Could not send step selection to the active voice session.'
                    )
                );
            }
            return;
        }
        // Disconnected / REST itinerary: preview step locally on map without faking backend state
        setInspectedStepIndex(step.index);
    };

    const handleClearItinerary = () => {
        setItinerary(null);
        setInspectedStepIndex(null);
        setStepNotice(null);
        setSidebarTab('places');
    };

    const renderSidebarTabs = () => (
        <View className="flex-row p-1 rounded-xl bg-slate-900/70 border border-white/10 mb-4">
            <TouchableOpacity
                onPress={() => setSidebarTab('itinerary')}
                className="flex-1 py-2 rounded-lg flex-row items-center justify-center"
                style={{
                    backgroundColor:
                        sidebarTab === 'itinerary' ? 'rgba(14, 165, 233, 0.22)' : 'transparent',
                }}
            >
                <Route size={14} color={sidebarTab === 'itinerary' ? '#38bdf8' : '#94a3b8'} />
                <Text
                    className="text-xs font-bold ml-1.5"
                    style={{ color: sidebarTab === 'itinerary' ? '#e0f2fe' : '#94a3b8' }}
                >
                    {t('map.itineraryTab', 'Itinerary')}
                </Text>
            </TouchableOpacity>
            <TouchableOpacity
                onPress={() => setSidebarTab('places')}
                className="flex-1 py-2 rounded-lg flex-row items-center justify-center"
                style={{
                    backgroundColor:
                        sidebarTab === 'places' ? 'rgba(14, 165, 233, 0.22)' : 'transparent',
                }}
            >
                <MapPin size={14} color={sidebarTab === 'places' ? '#38bdf8' : '#94a3b8'} />
                <Text
                    className="text-xs font-bold ml-1.5"
                    style={{ color: sidebarTab === 'places' ? '#e0f2fe' : '#94a3b8' }}
                >
                    {t('map.placesTab', { count: filteredDestinations.length })}
                </Text>
            </TouchableOpacity>
        </View>
    );

    const renderPlacesList = () => (
        <View>
            {usingFallbackCatalog && !specificLocation && (
                <View className="rounded-xl px-3 py-2 mb-3 bg-amber-500/10 border border-amber-500/25">
                    <Text className="text-amber-200 text-[11px]">
                        {t(
                            'map.offlineFallback',
                            'Offline fallback destinations shown (backend catalog unreachable).'
                        )}
                    </Text>
                </View>
            )}

            {selectedDestination && (
                <View
                    className="rounded-3xl overflow-hidden mb-5 border border-white/10"
                    style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.7)',
                    }}
                >
                    <View
                        style={{
                            height: 4,
                            backgroundColor: selectedDestination.color,
                        }}
                    />
                    <View className="p-4">
                        <View className="flex-row items-center mb-3">
                            <View
                                className="w-10 h-10 rounded-xl items-center justify-center mr-3"
                                style={{ backgroundColor: selectedDestination.color }}
                            >
                                <MapPin size={20} color="white" />
                            </View>
                            <View className="flex-1">
                                <Text className="text-white font-bold text-base">
                                    {selectedDestination.name}
                                </Text>
                                <Text className="text-slate-400 text-[11px] uppercase tracking-wider">
                                    {selectedDestination.category || t('map.selected')}
                                </Text>
                            </View>
                        </View>
                        {selectedDestination.desc && (
                            <Text className="text-slate-300 text-xs leading-5 mb-3">
                                {selectedDestination.desc}
                            </Text>
                        )}
                        <TouchableOpacity
                            className="rounded-xl py-2.5 items-center flex-row justify-center"
                            style={{ backgroundColor: selectedDestination.color }}
                            activeOpacity={0.9}
                            onPress={() =>
                                router.push({
                                    pathname: '/(protected)/home',
                                    params: { context: selectedDestination.name },
                                })
                            }
                        >
                            <Compass size={16} color="white" />
                            <Text className="text-white font-bold text-xs ml-2">
                                {t('nav.explore')}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            <View className="gap-2">
                {filteredDestinations.map((dest) => {
                    const isSelected = selectedDestination?.id === dest.id;
                    return (
                        <TouchableOpacity
                            key={dest.id}
                            onPress={() => handleMarkerClick(dest)}
                            className="flex-row items-center p-3 rounded-2xl border"
                            style={{
                                backgroundColor: isSelected
                                    ? 'rgba(255,255,255,0.08)'
                                    : 'rgba(30, 41, 59, 0.35)',
                                borderColor: isSelected ? dest.color : 'rgba(255,255,255,0.06)',
                            }}
                            activeOpacity={0.75}
                        >
                            <View
                                className="w-9 h-9 rounded-xl items-center justify-center mr-3"
                                style={{ backgroundColor: `${dest.color}22` }}
                            >
                                <MapPin size={16} color={dest.color} />
                            </View>
                            <View className="flex-1">
                                <Text
                                    className={`font-semibold text-sm ${isSelected ? 'text-white' : 'text-slate-200'}`}
                                    numberOfLines={1}
                                >
                                    {dest.name}
                                </Text>
                                <Text className="text-slate-500 text-xs" numberOfLines={1}>
                                    {dest.desc}
                                </Text>
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );

    if (isDesktop) {
        return (
            <View className="flex-1 overflow-hidden" style={{ backgroundColor: '#020617' }}>
                <View className="absolute inset-0 pointer-events-none">
                    <View className="absolute top-[-20%] right-[-10%] w-[1000px] h-[1000px] rounded-full opacity-10 bg-indigo-600 blur-[150px]" />
                    <View className="absolute bottom-[-20%] left-[-10%] w-[800px] h-[800px] rounded-full opacity-5 bg-sky-600 blur-[150px]" />
                </View>

                <View className="flex-1 flex-row relative z-10" style={{ height: '100%' }}>
                    {/* Map Column */}
                    <View className="flex-1 p-5 flex-col" style={{ minWidth: 0 }}>
                        <View className="flex-row flex-wrap items-center justify-between mb-4 z-20 gap-3">
                            <View className="flex-row items-center shrink-0">
                                <View
                                    className="w-10 h-10 rounded-2xl items-center justify-center mr-3"
                                    style={{ backgroundColor: '#0ea5e9' }}
                                >
                                    <Compass size={20} color="white" />
                                </View>
                                <View>
                                    <Text className="text-white text-xl font-bold tracking-tight">
                                        {t('nav.explore')}
                                    </Text>
                                    <Text className="text-slate-400 text-xs mt-0.5 font-medium">
                                        {itinerary
                                            ? `${itinerary.summary.days}d • ${itinerary.summary.total_distance_km.toFixed(1)} km`
                                            : `${filteredDestinations.length} ${t('map.availableDestinations')}`}
                                    </Text>
                                </View>
                            </View>

                            <View className="flex-row items-center gap-2 flex-1 justify-end" style={{ minWidth: 260 }}>
                                <View
                                    className="flex-row items-center px-3 py-2 rounded-2xl flex-1"
                                    style={{
                                        minWidth: 160,
                                        maxWidth: 250,
                                        backgroundColor: 'rgba(15, 23, 42, 0.65)',
                                        borderWidth: 1,
                                        borderColor: isSearchFocused
                                            ? '#38bdf8'
                                            : 'rgba(255,255,255,0.1)',
                                    }}
                                >
                                    <Search size={18} color={isSearchFocused ? '#38bdf8' : '#94a3b8'} />
                                    <TextInput
                                        value={searchQuery}
                                        onChangeText={setSearchQuery}
                                        onFocus={() => setIsSearchFocused(true)}
                                        onBlur={() => setIsSearchFocused(false)}
                                        placeholder={t('map.searchCity')}
                                        placeholderTextColor="#64748b"
                                        style={{
                                            flex: 1,
                                            marginLeft: 10,
                                            color: 'white',
                                            fontSize: 14,
                                            outlineStyle: 'none',
                                        } as object}
                                    />
                                    {searchQuery.length > 0 && (
                                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                                            <X size={16} color="#94a3b8" />
                                        </TouchableOpacity>
                                    )}
                                </View>

                                <TouchableOpacity
                                    onPress={() => setShowGuideAvatar((v) => !v)}
                                    activeOpacity={0.85}
                                    className="px-3.5 py-2.5 rounded-2xl flex-row items-center border"
                                    style={{
                                        backgroundColor: showGuideAvatar
                                            ? 'rgba(14, 165, 233, 0.2)'
                                            : 'rgba(15, 23, 42, 0.65)',
                                        borderColor: showGuideAvatar
                                            ? '#38bdf8'
                                            : 'rgba(255,255,255,0.1)',
                                    }}
                                >
                                    <User size={16} color={showGuideAvatar ? '#e0f2fe' : '#94a3b8'} />
                                    <Text
                                        className="font-semibold text-sm ml-1.5"
                                        style={{ color: showGuideAvatar ? '#e0f2fe' : '#cbd5e1' }}
                                    >
                                        {t('map.guide', 'Guide')}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setShowPreferencesModal(true)}
                                    activeOpacity={0.85}
                                    className="px-4 py-2.5 rounded-2xl flex-row items-center"
                                    style={{ backgroundColor: '#0ea5e9' }}
                                >
                                    <SlidersHorizontal size={16} color="white" />
                                    <Text className="text-white font-bold text-sm ml-2">
                                        {t('map.planTrip', 'Plan Trip')}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        <View
                            className="rounded-[2rem] overflow-hidden border border-white/10 relative"
                            style={{ flex: 1 }}
                        >
                            <LeafletMap
                                height="100%"
                                onMarkerClick={handleMarkerClick}
                                selectedId={selectedDestination?.id}
                                destinations={destinationsSource}
                                itinerary={itinerary}
                                activeStep={activeStep}
                                completedStepIndices={completedStepIndices}
                                inspectedStepIndex={inspectedStepIndex}
                                landmarkResult={landmarkResult}
                                geocodeLocations={geocodeLocations}
                                onStepClick={(step) => void handleStepSelect(step)}
                                recenterTrigger={recenterTrigger}
                            />
                        </View>

                        {itinerary && (
                            <View className="mt-3">
                                <TourControlBar inspectedStepIndex={inspectedStepIndex} />
                            </View>
                        )}
                        {stepNotice && (
                            <Text className="text-amber-300 text-xs mt-2 px-1">{stepNotice}</Text>
                        )}
                    </View>

                    {/* Right Sidebar */}
                    <View
                        className="w-80 shrink-0 py-5 px-4"
                        style={{
                            borderLeftWidth: 1,
                            borderLeftColor: 'rgba(255,255,255,0.06)',
                            backgroundColor: 'rgba(15, 23, 42, 0.45)',
                            height: '100%',
                        }}
                    >
                        {showGuideAvatar && (
                            <View
                                className="rounded-3xl overflow-hidden border border-white/10 mb-4"
                                style={{
                                    height: 220,
                                    backgroundColor: 'rgba(2, 6, 23, 0.65)',
                                }}
                            >
                                <GuideAvatar
                                    width="100%"
                                    height={220}
                                    mapSide={isRtlLanguage(i18n.language) ? 'right' : 'left'}
                                />
                            </View>
                        )}
                        {landmarkResult && (
                            <View className="mb-3">
                                <LandmarkResultCard
                                    result={landmarkResult}
                                    compact
                                    onViewOnMap={() => setRecenterTrigger((n) => n + 1)}
                                    onDismiss={() => setLandmarkResult(null)}
                                />
                            </View>
                        )}
                        {renderSidebarTabs()}
                        <ScrollView showsVerticalScrollIndicator={false}>
                            {sidebarTab === 'itinerary' ? (
                                <ItineraryPanel
                                    itinerary={itinerary}
                                    activeStep={activeStep}
                                    completedStepIndices={completedStepIndices}
                                    inspectedStepIndex={inspectedStepIndex}
                                    onSelectStep={(step) => void handleStepSelect(step)}
                                    onOpenPreferences={() => setShowPreferencesModal(true)}
                                    onClearItinerary={handleClearItinerary}
                                />
                            ) : (
                                renderPlacesList()
                            )}
                        </ScrollView>
                    </View>
                </View>

                <PreferencesModal
                    visible={showPreferencesModal}
                    onClose={() => setShowPreferencesModal(false)}
                    onItineraryGenerated={() => setRecenterTrigger((n) => n + 1)}
                />
            </View>
        );
    }

    // Mobile & Tablet layout
    return (
        <View className="flex-1 bg-slate-950">
            <ScrollView
                className="flex-1"
                contentContainerStyle={{
                    paddingBottom: 130,
                    paddingHorizontal: isTablet ? 32 : 20,
                    paddingTop: isTablet ? 40 : 56,
                }}
            >
                <View style={isTablet ? { maxWidth: 720, alignSelf: 'center', width: '100%' } : undefined}>
                    <View className="flex-row items-center justify-between mb-4">
                        <View className="flex-row items-center">
                            <View
                                className="w-11 h-11 rounded-2xl items-center justify-center mr-3"
                                style={{ backgroundColor: '#0ea5e9' }}
                            >
                                <Compass size={22} color="white" />
                            </View>
                            <Text className="text-white text-2xl font-bold tracking-tight">
                                {t('nav.explore')}
                            </Text>
                        </View>
                        <View className="flex-row items-center gap-2">
                            <TouchableOpacity
                                onPress={() => setShowGuideAvatar((v) => !v)}
                                activeOpacity={0.85}
                                className="px-3 py-2 rounded-xl flex-row items-center border"
                                style={{
                                    backgroundColor: showGuideAvatar
                                        ? 'rgba(14, 165, 233, 0.2)'
                                        : 'rgba(15, 23, 42, 0.65)',
                                    borderColor: showGuideAvatar
                                        ? '#38bdf8'
                                        : 'rgba(255,255,255,0.1)',
                                }}
                            >
                                <User size={14} color={showGuideAvatar ? '#e0f2fe' : '#94a3b8'} />
                                <Text
                                    className="font-semibold text-xs ml-1"
                                    style={{ color: showGuideAvatar ? '#e0f2fe' : '#cbd5e1' }}
                                >
                                    {t('map.guide', 'Guide')}
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setShowPreferencesModal(true)}
                                className="px-3.5 py-2 rounded-xl flex-row items-center"
                                style={{ backgroundColor: '#0ea5e9' }}
                            >
                                <SlidersHorizontal size={15} color="white" />
                                <Text className="text-white font-bold text-xs ml-1.5">
                                    {t('map.planTrip', 'Plan Trip')}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View className="flex-row items-center p-3.5 rounded-2xl mb-4 bg-slate-900/60 border border-white/10">
                        <Search size={18} color="#94a3b8" />
                        <TextInput
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            placeholder={t('map.search')}
                            placeholderTextColor="#64748b"
                            style={{ flex: 1, marginLeft: 10, color: 'white', fontSize: 15 }}
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setSearchQuery('')}>
                                <X size={16} color="#94a3b8" />
                            </TouchableOpacity>
                        )}
                    </View>

                    {showGuideAvatar && (
                        <View
                            className="rounded-3xl overflow-hidden border border-white/10 mb-4"
                            style={{
                                height: 220,
                                backgroundColor: 'rgba(2, 6, 23, 0.65)',
                            }}
                        >
                            <GuideAvatar width="100%" height={220} mapSide="right" />
                        </View>
                    )}

                    {landmarkResult && (
                        <View className="mb-4">
                            <LandmarkResultCard
                                result={landmarkResult}
                                compact
                                onViewOnMap={() => setRecenterTrigger((n) => n + 1)}
                                onDismiss={() => setLandmarkResult(null)}
                            />
                        </View>
                    )}

                    <View
                        className="rounded-3xl overflow-hidden mb-4 border border-white/10 bg-slate-900/30"
                        style={{ height: 320 }}
                    >
                        <LeafletMap
                            height={320}
                            onMarkerClick={handleMarkerClick}
                            selectedId={selectedDestination?.id}
                            destinations={destinationsSource}
                            itinerary={itinerary}
                            activeStep={activeStep}
                            completedStepIndices={completedStepIndices}
                            inspectedStepIndex={inspectedStepIndex}
                            landmarkResult={landmarkResult}
                            geocodeLocations={geocodeLocations}
                            onStepClick={(step) => void handleStepSelect(step)}
                            recenterTrigger={recenterTrigger}
                        />
                    </View>

                    {itinerary && (
                        <View className="mb-4">
                            <TourControlBar inspectedStepIndex={inspectedStepIndex} />
                        </View>
                    )}
                    {stepNotice && (
                        <Text className="text-amber-300 text-xs mb-3">{stepNotice}</Text>
                    )}

                    {renderSidebarTabs()}
                    {sidebarTab === 'itinerary' ? (
                        <ItineraryPanel
                            itinerary={itinerary}
                            activeStep={activeStep}
                            completedStepIndices={completedStepIndices}
                            inspectedStepIndex={inspectedStepIndex}
                            onSelectStep={(step) => void handleStepSelect(step)}
                            onOpenPreferences={() => setShowPreferencesModal(true)}
                            onClearItinerary={handleClearItinerary}
                        />
                    ) : (
                        renderPlacesList()
                    )}
                </View>
            </ScrollView>

            <PreferencesModal
                visible={showPreferencesModal}
                onClose={() => setShowPreferencesModal(false)}
                onItineraryGenerated={() => setRecenterTrigger((n) => n + 1)}
            />
        </View>
    );
}
