/**
 * Universal Map Component (Web Implementation)
 * Uses bundled Leaflet (no CDN script dependency), SSR-safe via dynamic import.
 */
import i18n from 'i18next';
import 'leaflet/dist/leaflet.css';
import type {
    LeafletLayerGroup,
    LeafletMap as LeafletMapInstance,
    LeafletMarker,
    LeafletStatic,
} from 'leaflet';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import type { Itinerary } from '../types/itinerary';
import type {
    GeocodeLocation,
    LandmarkResult,
    Step,
    StepFocusPayload,
} from '../types/messages';
import {
    collectMapBoundsPoints,
    extractDayRoutes,
    flattenItinerarySteps,
    getStepVisualState,
    type StepVisualState,
} from '../utils/mapGeometry';

// Fallback Morocco destinations when backend catalog POIs are unavailable
export const MOROCCO_DESTINATIONS: MapDestination[] = [
    { id: 1, name: 'Marrakech', lat: 31.6295, lng: -7.9811, descKey: 'destinations.marrakech', color: '#f59e0b', icon: 'sunny' },
    { id: 2, name: 'Fès', lat: 34.0181, lng: -5.0078, descKey: 'destinations.fes', color: '#8b5cf6', icon: 'business' },
    { id: 3, name: 'Chefchaouen', lat: 35.1688, lng: -5.2636, descKey: 'destinations.chefchaouen', color: '#0ea5e9', icon: 'water' },
    { id: 4, name: 'Essaouira', lat: 31.5085, lng: -9.7595, descKey: 'destinations.essaouira', color: '#10b981', icon: 'boat' },
    { id: 5, name: 'Casablanca', lat: 33.5731, lng: -7.5898, descKey: 'destinations.casablanca', color: '#ec4899', icon: 'storefront' },
    { id: 6, name: 'Rabat', lat: 34.0209, lng: -6.8416, descKey: 'destinations.rabat', color: '#6366f1', icon: 'flag' },
    { id: 7, name: 'Tanger', lat: 35.7595, lng: -5.8340, descKey: 'destinations.tangier', color: '#14b8a6', icon: 'compass' },
    { id: 8, name: 'Agadir', lat: 30.4278, lng: -9.5981, descKey: 'destinations.agadir', color: '#f97316', icon: 'umbrella' },
].map((dest) => ({
    ...dest,
    get desc() {
        return i18n.t(dest.descKey);
    },
}));

export interface MapDestination {
    id: number | string;
    name: string;
    lat: number;
    lng: number;
    desc?: string;
    color: string;
    icon?: string;
    category?: string;
    descKey?: string;
}

export interface UniversalMapProps {
    height?: number | string;
    onMarkerClick?: (destination: MapDestination) => void;
    selectedId?: number | string | null;
    destinations?: MapDestination[];
    itinerary?: Itinerary | null;
    activeStep?: StepFocusPayload | null;
    completedStepIndices?: number[];
    inspectedStepIndex?: number | null;
    landmarkResult?: LandmarkResult | null;
    geocodeLocations?: GeocodeLocation[];
    onStepClick?: (step: Step, day: number) => void;
    recenterTrigger?: number;
}

const MOROCCO_CENTER: [number, number] = [32.5, -6.5];
const MOROCCO_ZOOM = 6;

export default function UniversalMap({
    height = 400,
    onMarkerClick,
    selectedId,
    destinations = MOROCCO_DESTINATIONS,
    itinerary = null,
    activeStep = null,
    completedStepIndices = [],
    inspectedStepIndex = null,
    landmarkResult = null,
    geocodeLocations = [],
    onStepClick,
    recenterTrigger = 0,
}: UniversalMapProps) {
    const mapRef = useRef<HTMLDivElement | null>(null);
    const leafletRef = useRef<LeafletStatic | null>(null);
    const mapInstanceRef = useRef<LeafletMapInstance | null>(null);
    const destinationsLayerRef = useRef<LeafletLayerGroup | null>(null);
    const routesLayerRef = useRef<LeafletLayerGroup | null>(null);
    const stepsLayerRef = useRef<LeafletLayerGroup | null>(null);
    const landmarkLayerRef = useRef<LeafletLayerGroup | null>(null);
    const geocodeLayerRef = useRef<LeafletLayerGroup | null>(null);
    const stepMarkersRef = useRef<Map<number, LeafletMarker>>(new Map());
    const lastFittedItineraryIdRef = useRef<string | null>(null);
    const lastLandmarkIdRef = useRef<string | null>(null);
    const tileErrorCountRef = useRef(0);
    const [isLoaded, setIsLoaded] = useState(false);
    const [tileError, setTileError] = useState(false);

    const fitAllActiveBounds = useCallback(() => {
        const map = mapInstanceRef.current;
        const L = leafletRef.current;
        if (!map || !L) return;

        const points = collectMapBoundsPoints({
            itinerary,
            landmarkResult,
            geocodeLocations,
            destinations,
        });

        if (points.length === 0) {
            map.setView(MOROCCO_CENTER, MOROCCO_ZOOM);
            return;
        }
        if (points.length === 1) {
            map.flyTo(points[0], 14, { duration: 0.9 });
            return;
        }
        const bounds = L.latLngBounds(points);
        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
        }
    }, [itinerary, landmarkResult, geocodeLocations, destinations]);

    // Initialize bundled Leaflet map once (client-side only)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        let cancelled = false;

        const initMap = async () => {
            if (!mapRef.current || mapInstanceRef.current) return;
            const mod = await import('leaflet');
            if (cancelled || !mapRef.current) return;

            const L: LeafletStatic =
                (mod as unknown as { default?: LeafletStatic }).default ??
                (mod as unknown as LeafletStatic);
            leafletRef.current = L;

            const map = L.map(mapRef.current, {
                zoomControl: false,
                attributionControl: false,
            }).setView(MOROCCO_CENTER, MOROCCO_ZOOM);

            const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution:
                    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
                maxZoom: 19,
                crossOrigin: true,
            });
            tiles.on('tileerror', () => {
                tileErrorCountRef.current += 1;
                if (tileErrorCountRef.current >= 2) {
                    setTileError(true);
                }
            });
            tiles.on('tileload', () => {
                tileErrorCountRef.current = 0;
                setTileError(false);
            });
            tiles.addTo(map);

            L.control.zoom({ position: 'bottomright' }).addTo(map);
            L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);

            routesLayerRef.current = L.layerGroup().addTo(map);
            destinationsLayerRef.current = L.layerGroup().addTo(map);
            geocodeLayerRef.current = L.layerGroup().addTo(map);
            landmarkLayerRef.current = L.layerGroup().addTo(map);
            stepsLayerRef.current = L.layerGroup().addTo(map);

            mapInstanceRef.current = map;
            setIsLoaded(true);
        };

        const markersMap = stepMarkersRef.current;
        void initMap();

        return () => {
            cancelled = true;
            if (mapInstanceRef.current) {
                mapInstanceRef.current.remove();
                mapInstanceRef.current = null;
                leafletRef.current = null;
                destinationsLayerRef.current = null;
                routesLayerRef.current = null;
                stepsLayerRef.current = null;
                landmarkLayerRef.current = null;
                geocodeLayerRef.current = null;
                markersMap.clear();
            }
        };
    }, []);

    // Render POI / destination pins (dimmed or hidden when an itinerary is active)
    useEffect(() => {
        const L = leafletRef.current;
        const layer = destinationsLayerRef.current;
        if (!isLoaded || !L || !layer) return;

        layer.clearLayers();
        if (itinerary) return;

        destinations.forEach((dest) => {
            const isSelected = selectedId === dest.id;
            const marker = L.marker([dest.lat, dest.lng], {
                icon: createMarkerIcon(dest.color, isSelected, L),
            }).addTo(layer);

            marker.bindPopup(createPopupContent(dest), {
                closeButton: false,
                className: 'premium-popup',
                offset: [0, -10],
            });

            marker.on('click', () => {
                onMarkerClick?.(dest);
            });

            marker.on('mouseover', () => {
                marker.openPopup();
            });
        });
    }, [destinations, isLoaded, selectedId, onMarkerClick, itinerary]);

    // Fit bounds for destination selection when no itinerary is active
    useEffect(() => {
        const map = mapInstanceRef.current;
        const L = leafletRef.current;
        if (!isLoaded || !map || !L || itinerary) return;

        if (selectedId !== null && selectedId !== undefined) {
            const dest = destinations.find((d) => d.id === selectedId);
            if (dest) {
                map.flyTo([dest.lat, dest.lng], 12, { duration: 1.0 });
                return;
            }
        }
        if (destinations.length === 1) {
            map.flyTo([destinations[0].lat, destinations[0].lng], 13, { duration: 1.2 });
        } else if (destinations.length > 1) {
            const bounds = L.latLngBounds(destinations.map((d) => [d.lat, d.lng]));
            if (bounds.isValid()) {
                map.fitBounds(bounds, { padding: [50, 50], maxZoom: 13 });
            }
        }
    }, [selectedId, destinations, isLoaded, itinerary]);

    // Render GeoJSON itinerary routes & numbered step markers
    useEffect(() => {
        const map = mapInstanceRef.current;
        const L = leafletRef.current;
        const routesLayer = routesLayerRef.current;
        const stepsLayer = stepsLayerRef.current;
        if (!isLoaded || !map || !L || !routesLayer || !stepsLayer) return;

        routesLayer.clearLayers();
        stepsLayer.clearLayers();
        stepMarkersRef.current.clear();

        if (!itinerary) {
            lastFittedItineraryIdRef.current = null;
            return;
        }

        const routes = extractDayRoutes(itinerary);
        routes.forEach((route) => {
            L.polyline(route.positions, {
                color: route.color,
                weight: 4,
                opacity: 0.85,
                lineJoin: 'round',
                lineCap: 'round',
            }).addTo(routesLayer);
        });

        const steps = flattenItinerarySteps(itinerary);
        steps.forEach(({ day, step, color }) => {
            let state: StepVisualState = getStepVisualState(
                step.index,
                activeStep,
                completedStepIndices
            );
            if (state === 'upcoming' && inspectedStepIndex === step.index) {
                state = 'active';
            }

            const marker = L.marker([step.poi.lat, step.poi.lng], {
                icon: createStepMarkerIcon(step.index + 1, color, state, L),
                zIndexOffset: state === 'active' ? 1000 : state === 'completed' ? 200 : 100,
            }).addTo(stepsLayer);

            marker.bindPopup(createStepPopupContent(step, day, state, color), {
                closeButton: false,
                className: 'premium-popup',
                offset: [0, -14],
            });

            marker.on('click', () => {
                onStepClick?.(step, day);
            });

            stepMarkersRef.current.set(step.index, marker);
        });

        if (lastFittedItineraryIdRef.current !== itinerary.itinerary_id) {
            lastFittedItineraryIdRef.current = itinerary.itinerary_id;
            const points = collectMapBoundsPoints({ itinerary });
            if (points.length === 1) {
                map.flyTo(points[0], 15, { duration: 1.0 });
            } else if (points.length > 1) {
                const bounds = L.latLngBounds(points);
                if (bounds.isValid()) {
                    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
                }
            }
        }
    }, [
        itinerary,
        activeStep,
        completedStepIndices,
        inspectedStepIndex,
        isLoaded,
        onStepClick,
    ]);

    // Auto-center on active step_focus from backend
    useEffect(() => {
        const map = mapInstanceRef.current;
        if (!isLoaded || !map || !activeStep) return;

        map.flyTo([activeStep.lat, activeStep.lng], 15, { duration: 1.0 });
        stepMarkersRef.current.get(activeStep.index)?.openPopup();
    }, [activeStep, isLoaded]);

    // Local preview centering when user clicks a step while disconnected
    useEffect(() => {
        const map = mapInstanceRef.current;
        if (!isLoaded || !map || !itinerary || inspectedStepIndex === null) return;

        const target = flattenItinerarySteps(itinerary).find(
            (item) => item.step.index === inspectedStepIndex
        );
        if (!target) return;

        map.flyTo([target.step.poi.lat, target.step.poi.lng], 15, { duration: 0.9 });
        stepMarkersRef.current.get(inspectedStepIndex)?.openPopup();
    }, [inspectedStepIndex, itinerary, isLoaded]);

    // Render recognized landmark marker
    useEffect(() => {
        const map = mapInstanceRef.current;
        const L = leafletRef.current;
        const layer = landmarkLayerRef.current;
        if (!isLoaded || !map || !L || !layer) return;

        layer.clearLayers();
        if (landmarkResult?.status !== 'recognized' || !landmarkResult.landmark) {
            lastLandmarkIdRef.current = null;
            return;
        }

        const lm = landmarkResult.landmark;
        const marker = L.marker([lm.lat, lm.lng], {
            icon: createLandmarkMarkerIcon(L),
            zIndexOffset: 1200,
        }).addTo(layer);

        marker.bindPopup(
            `
                <div style="padding: 14px; font-family: system-ui, -apple-system, sans-serif;">
                    <div style="font-size: 10px; font-weight: 700; letter-spacing: 0.08em; color: #fbbf24; text-transform: uppercase; margin-bottom: 4px;">${escapeHtml(i18n.t('landmark.recognized', 'Recognized Landmark'))}</div>
                    <div style="font-size: 15px; font-weight: 700; color: white;">${escapeHtml(lm.name)}</div>
                    <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">${escapeHtml(lm.city)}</div>
                </div>
            `,
            { closeButton: false, className: 'premium-popup', offset: [0, -14] }
        );

        if (lastLandmarkIdRef.current !== lm.id) {
            lastLandmarkIdRef.current = lm.id;
            map.flyTo([lm.lat, lm.lng], 15, { duration: 1.0 });
            marker.openPopup();
        }
    }, [landmarkResult, isLoaded]);

    // Render geocode_data recommended locations
    useEffect(() => {
        const L = leafletRef.current;
        const layer = geocodeLayerRef.current;
        if (!isLoaded || !L || !layer) return;

        layer.clearLayers();
        geocodeLocations.forEach((loc) => {
            const marker = L.marker([loc.lat, loc.lng], {
                icon: createMarkerIcon('#ec4899', false, L),
                zIndexOffset: 500,
            }).addTo(layer);

            marker.bindPopup(
                createPopupContent({
                    id: `geo-${loc.name}-${loc.lat}`,
                    name: loc.name,
                    lat: loc.lat,
                    lng: loc.lng,
                    desc: loc.desc,
                    color: '#ec4899',
                }),
                { closeButton: false, className: 'premium-popup', offset: [0, -10] }
            );
        });
    }, [geocodeLocations, isLoaded]);

    // External recenter trigger
    useEffect(() => {
        if (!isLoaded || recenterTrigger <= 0) return;
        fitAllActiveBounds();
    }, [recenterTrigger, isLoaded, fitAllActiveBounds]);

    return (
        <View style={{ position: 'relative', height: typeof height === 'string' ? '100%' : height }}>
            <div
                ref={mapRef as React.RefObject<HTMLDivElement>}
                style={{
                    height: '100%',
                    width: '100%',
                    borderRadius: 16,
                    overflow: 'hidden',
                    backgroundColor: '#0f172a',
                }}
            />
            {isLoaded && tileError && (
                <View
                    style={{
                        position: 'absolute',
                        top: 14,
                        left: 14,
                        zIndex: 600,
                        backgroundColor: 'rgba(15, 23, 42, 0.92)',
                        borderColor: 'rgba(245, 158, 11, 0.45)',
                        borderWidth: 1,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        maxWidth: 260,
                    }}
                >
                    <Text style={{ color: '#fde68a', fontSize: 11, fontWeight: '600' }}>
                        {i18n.t('map.tileLoadError', 'Map tiles temporarily unavailable.')}
                    </Text>
                </View>
            )}
            {isLoaded && (
                <TouchableOpacity
                    onPress={fitAllActiveBounds}
                    activeOpacity={0.85}
                    style={{
                        position: 'absolute',
                        top: 14,
                        right: 14,
                        zIndex: 600,
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        borderColor: 'rgba(56, 189, 248, 0.35)',
                        borderWidth: 1,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                    }}
                >
                    <Text style={{ color: '#e2e8f0', fontSize: 12, fontWeight: '600' }}>
                        {i18n.t('map.recenter', 'Recenter')}
                    </Text>
                </TouchableOpacity>
            )}
            {!isLoaded && (
                <View
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: '#0f172a',
                        borderRadius: 16,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    <ActivityIndicator size="large" color="#0ea5e9" />
                    <Text style={{ color: '#64748b', marginTop: 12 }}>{i18n.t('map.loadingMap')}</Text>
                </View>
            )}
            <style>
                {`
                    .leaflet-control-zoom {
                        border: none !important;
                        box-shadow: 0 4px 20px rgba(0,0,0,0.4) !important;
                        border-radius: 12px !important;
                        overflow: hidden;
                        background: rgba(30, 41, 59, 0.9) !important;
                        backdrop-filter: blur(8px);
                    }
                    .leaflet-control-zoom a {
                        background: transparent !important;
                        color: #94a3b8 !important;
                        border: none !important;
                        width: 36px !important;
                        height: 36px !important;
                        line-height: 36px !important;
                        font-size: 18px !important;
                        font-weight: 400 !important;
                        transition: all 0.2s ease;
                    }
                    .leaflet-control-zoom a:hover {
                        background: rgba(14, 165, 233, 0.2) !important;
                        color: #0ea5e9 !important;
                    }
                    .leaflet-control-zoom-in {
                        border-bottom: 1px solid rgba(71, 85, 105, 0.3) !important;
                    }
                    .leaflet-control-attribution {
                        background: rgba(15, 23, 42, 0.8) !important;
                        color: #475569 !important;
                        font-size: 10px !important;
                        padding: 4px 8px !important;
                        border-radius: 8px !important;
                        backdrop-filter: blur(4px);
                    }
                    .leaflet-control-attribution a {
                        color: #64748b !important;
                    }
                    .premium-popup .leaflet-popup-content-wrapper {
                        background: rgba(15, 23, 42, 0.96) !important;
                        border-radius: 16px !important;
                        box-shadow: 0 20px 40px rgba(0,0,0,0.5), 0 0 30px rgba(14, 165, 233, 0.12) !important;
                        border: 1px solid rgba(71, 85, 105, 0.45) !important;
                        backdrop-filter: blur(12px);
                        padding: 0 !important;
                    }
                    .premium-popup .leaflet-popup-content {
                        margin: 0 !important;
                        min-width: 185px;
                    }
                    .premium-popup .leaflet-popup-tip {
                        background: rgba(15, 23, 42, 0.96) !important;
                        border: none !important;
                        box-shadow: none !important;
                    }
                    .marker-selected {
                        animation: markerBounce 0.5s ease-out;
                    }
                    .step-marker-active {
                        animation: stepPulse 1.6s ease-in-out infinite;
                    }
                    @keyframes stepPulse {
                        0%, 100% { transform: scale(1); }
                        50% { transform: scale(1.12); }
                    }
                    @keyframes markerBounce {
                        0% { transform: translateY(0); }
                        30% { transform: translateY(-8px); }
                        60% { transform: translateY(-4px); }
                        100% { transform: translateY(0); }
                    }
                `}
            </style>
        </View>
    );
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function createMarkerIcon(color: string, isSelected: boolean, L: LeafletStatic) {
    const size = isSelected ? 38 : 28;
    return L.divIcon({
        className: 'custom-marker',
        html: `
            <div class="${isSelected ? 'marker-selected' : ''}" style="
                width: ${size}px;
                height: ${size}px;
                position: relative;
            ">
                <div style="
                    position: absolute;
                    inset: 0;
                    background: ${color};
                    border-radius: 50% 50% 50% 0;
                    transform: rotate(-45deg);
                    box-shadow: 0 4px 15px ${color}60, 0 2px 8px rgba(0,0,0,0.3);
                    border: 2px solid rgba(255,255,255,0.9);
                "></div>
                <div style="
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -55%);
                    width: ${size * 0.38}px;
                    height: ${size * 0.38}px;
                    background: white;
                    border-radius: 50%;
                "></div>
            </div>
        `,
        iconSize: [size, size],
        iconAnchor: [size / 2, size],
        popupAnchor: [0, -size],
    });
}

function createStepMarkerIcon(
    displayNumber: number,
    dayColor: string,
    state: StepVisualState,
    L: LeafletStatic
) {
    const size = state === 'active' ? 40 : 30;
    const bg =
        state === 'completed'
            ? '#10b981'
            : state === 'active'
                ? dayColor
                : '#0f172a';
    const border =
        state === 'active'
            ? '3px solid #ffffff'
            : state === 'completed'
                ? '2px solid #d1fae5'
                : `2.5px solid ${dayColor}`;
    const shadow =
        state === 'active'
            ? `0 0 0 6px ${dayColor}40, 0 8px 20px rgba(0,0,0,0.5)`
            : '0 4px 12px rgba(0,0,0,0.45)';
    const label = state === 'completed' ? '✓' : String(displayNumber);

    return L.divIcon({
        className: 'step-marker',
        html: `
            <div class="${state === 'active' ? 'step-marker-active' : ''}" style="
                width: ${size}px;
                height: ${size}px;
                border-radius: 9999px;
                background: ${bg};
                border: ${border};
                box-shadow: ${shadow};
                display: flex;
                align-items: center;
                justify-content: center;
                color: #ffffff;
                font-family: system-ui, -apple-system, sans-serif;
                font-size: ${state === 'active' ? 15 : 13}px;
                font-weight: 800;
                cursor: pointer;
            ">${label}</div>
        `,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2],
    });
}

function createLandmarkMarkerIcon(L: LeafletStatic) {
    return L.divIcon({
        className: 'landmark-marker',
        html: `
            <div style="
                width: 38px;
                height: 38px;
                border-radius: 12px;
                background: #f59e0b;
                border: 2.5px solid #fef3c7;
                box-shadow: 0 0 0 5px rgba(245,158,11,0.3), 0 8px 20px rgba(0,0,0,0.45);
                display: flex;
                align-items: center;
                justify-content: center;
                color: #0f172a;
                font-size: 18px;
                font-weight: 900;
            ">★</div>
        `,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
        popupAnchor: [0, -20],
    });
}

function createStepPopupContent(
    step: Step,
    day: number,
    state: StepVisualState,
    dayColor: string
) {
    const stateLabel =
        state === 'active'
            ? i18n.t('map.activeStop', 'Active Stop')
            : state === 'completed'
                ? i18n.t('map.completed', 'Completed')
                : i18n.t('map.upcoming', 'Upcoming');
    return `
        <div style="padding: 14px; font-family: system-ui, -apple-system, sans-serif;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <span style="font-size:10px;font-weight:700;color:${dayColor};text-transform:uppercase;letter-spacing:0.06em;">
                    ${escapeHtml(i18n.t('map.dayLabel', { day: day + 1 }))} • ${escapeHtml(i18n.t('map.stopLabel', { stop: step.index + 1 }))}
                </span>
                <span style="font-size:10px;font-weight:700;color:${state === 'completed' ? '#34d399' : state === 'active' ? '#f8fafc' : '#94a3b8'};">
                    ${stateLabel}
                </span>
            </div>
            <div style="font-weight:700;font-size:14px;color:#ffffff;margin-bottom:4px;">${escapeHtml(step.poi.name)}</div>
            <div style="font-size:12px;color:#94a3b8;">
                ${escapeHtml(step.arrival)}–${escapeHtml(step.departure)} (${step.visit_minutes} min)
            </div>
        </div>
    `;
}

function createPopupContent(dest: MapDestination) {
    return `
        <div style="padding: 16px;">
            <div style="display: flex; align-items: center; margin-bottom: 8px;">
                <div style="
                    width: 32px;
                    height: 32px;
                    background: ${dest.color}30;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin-right: 12px;
                ">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="${dest.color}">
                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                    </svg>
                </div>
                <div>
                    <div style="font-family: system-ui, -apple-system, sans-serif; font-weight: 600; font-size: 15px; color: white;">${escapeHtml(dest.name)}</div>
                    <div style="font-family: system-ui, -apple-system, sans-serif; font-size: 12px; color: #94a3b8;">${escapeHtml(dest.desc || '')}</div>
                </div>
            </div>
            <a href="https://www.openstreetmap.org/?mlat=${dest.lat}&mlon=${dest.lng}#map=15/${dest.lat}/${dest.lng}"
               target="_blank"
               rel="noopener noreferrer"
               style="
                display: block;
                background: rgba(255, 255, 255, 0.1);
                color: #94a3b8;
                font-family: system-ui, -apple-system, sans-serif;
                font-size: 11px;
                font-weight: 500;
                padding: 6px 16px;
                border-radius: 10px;
                text-align: center;
                text-decoration: none;
                margin-top: 8px;
            ">
                ${escapeHtml(i18n.t('map.openInOsm', 'Open in OpenStreetMap ↗'))}
            </a>
        </div>
    `;
}
