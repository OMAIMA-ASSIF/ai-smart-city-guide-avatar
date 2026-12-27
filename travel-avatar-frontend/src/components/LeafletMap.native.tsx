/**
 * Universal Map Component (Native Implementation)
 * Uses react-native-maps with matching props to LeafletMap.web.tsx.
 */
import i18n from 'i18next';
import React, { useCallback, useEffect, useRef } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import MapView, { Callout, Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps';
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
} from '../utils/mapGeometry';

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
    const mapRef = useRef<MapView>(null);

    const fitAllActiveBounds = useCallback(() => {
        if (!mapRef.current) return;
        const points = collectMapBoundsPoints({
            itinerary,
            landmarkResult,
            geocodeLocations,
            destinations,
        });
        if (points.length === 0) return;
        if (points.length === 1) {
            mapRef.current.animateToRegion(
                {
                    latitude: points[0][0],
                    longitude: points[0][1],
                    latitudeDelta: 0.03,
                    longitudeDelta: 0.03,
                },
                800
            );
            return;
        }
        mapRef.current.fitToCoordinates(
            points.map(([latitude, longitude]) => ({ latitude, longitude })),
            { edgePadding: { top: 48, right: 48, bottom: 48, left: 48 }, animated: true }
        );
    }, [itinerary, landmarkResult, geocodeLocations, destinations]);

    useEffect(() => {
        if (activeStep && mapRef.current) {
            mapRef.current.animateToRegion(
                {
                    latitude: activeStep.lat,
                    longitude: activeStep.lng,
                    latitudeDelta: 0.025,
                    longitudeDelta: 0.025,
                },
                800
            );
        }
    }, [activeStep]);

    useEffect(() => {
        if (!itinerary || inspectedStepIndex === null || !mapRef.current) return;
        const target = flattenItinerarySteps(itinerary).find(
            (item) => item.step.index === inspectedStepIndex
        );
        if (target) {
            mapRef.current.animateToRegion(
                {
                    latitude: target.step.poi.lat,
                    longitude: target.step.poi.lng,
                    latitudeDelta: 0.025,
                    longitudeDelta: 0.025,
                },
                800
            );
        }
    }, [inspectedStepIndex, itinerary]);

    useEffect(() => {
        if (selectedId && !itinerary && mapRef.current) {
            const dest = destinations.find((d) => d.id === selectedId);
            if (dest) {
                mapRef.current.animateToRegion(
                    {
                        latitude: dest.lat,
                        longitude: dest.lng,
                        latitudeDelta: 0.5,
                        longitudeDelta: 0.5,
                    },
                    1000
                );
            }
        }
    }, [selectedId, destinations, itinerary]);

    useEffect(() => {
        if (recenterTrigger > 0) {
            fitAllActiveBounds();
        }
    }, [recenterTrigger, fitAllActiveBounds]);

    const routes = itinerary ? extractDayRoutes(itinerary) : [];
    const steps = itinerary ? flattenItinerarySteps(itinerary) : [];

    return (
        <View
            style={{
                position: 'relative',
                height: typeof height === 'number' ? height : 400,
                borderRadius: 16,
                overflow: 'hidden',
            }}
        >
            <MapView
                ref={mapRef}
                provider={PROVIDER_DEFAULT}
                style={{ width: '100%', height: '100%' }}
                initialRegion={{
                    latitude: 31.7917,
                    longitude: -7.0926,
                    latitudeDelta: 5,
                    longitudeDelta: 5,
                }}
                userInterfaceStyle="dark"
            >
                {routes.map((route) => (
                    <Polyline
                        key={`route-${route.day}`}
                        coordinates={route.positions.map(([latitude, longitude]) => ({
                            latitude,
                            longitude,
                        }))}
                        strokeColor={route.color}
                        strokeWidth={4}
                    />
                ))}

                {!itinerary &&
                    destinations.map((dest) => (
                        <Marker
                            key={dest.id}
                            coordinate={{ latitude: dest.lat, longitude: dest.lng }}
                            title={dest.name}
                            description={dest.desc}
                            pinColor={dest.color}
                            onPress={() => onMarkerClick?.(dest)}
                        >
                            <Callout>
                                <View style={{ padding: 10, minWidth: 150 }}>
                                    <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 5 }}>
                                        {dest.name}
                                    </Text>
                                    <Text style={{ fontSize: 12, color: '#666' }}>{dest.desc}</Text>
                                </View>
                            </Callout>
                        </Marker>
                    ))}

                {steps.map(({ day, step, color }) => {
                    const state = getStepVisualState(step.index, activeStep, completedStepIndices);
                    const isActive = state === 'active' || inspectedStepIndex === step.index;
                    const bg =
                        state === 'completed'
                            ? '#10b981'
                            : isActive
                                ? color
                                : '#0f172a';
                    return (
                        <Marker
                            key={`step-${step.index}`}
                            coordinate={{ latitude: step.poi.lat, longitude: step.poi.lng }}
                            title={`${i18n.t('map.stopLabel', { stop: step.index + 1 })}: ${step.poi.name}`}
                            description={`${step.arrival}–${step.departure} (${step.visit_minutes} min)`}
                            onPress={() => onStepClick?.(step, day)}
                        >
                            <View
                                style={{
                                    width: isActive ? 36 : 28,
                                    height: isActive ? 36 : 28,
                                    borderRadius: 18,
                                    backgroundColor: bg,
                                    borderWidth: isActive ? 3 : 2,
                                    borderColor: isActive ? '#ffffff' : color,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>
                                    {state === 'completed' ? '✓' : step.index + 1}
                                </Text>
                            </View>
                        </Marker>
                    );
                })}

                {landmarkResult?.status === 'recognized' && landmarkResult.landmark && (
                    <Marker
                        coordinate={{
                            latitude: landmarkResult.landmark.lat,
                            longitude: landmarkResult.landmark.lng,
                        }}
                        title={landmarkResult.landmark.name}
                        description={landmarkResult.landmark.city}
                        pinColor="#f59e0b"
                    />
                )}

                {geocodeLocations.map((loc, i) => (
                    <Marker
                        key={`geo-${i}-${loc.name}`}
                        coordinate={{ latitude: loc.lat, longitude: loc.lng }}
                        title={loc.name}
                        description={loc.desc}
                        pinColor="#ec4899"
                    />
                ))}
            </MapView>

            <TouchableOpacity
                onPress={fitAllActiveBounds}
                style={{
                    position: 'absolute',
                    top: 12,
                    right: 12,
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    borderColor: 'rgba(56, 189, 248, 0.35)',
                    borderWidth: 1,
                    borderRadius: 10,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                }}
            >
                <Text style={{ color: '#e2e8f0', fontSize: 12, fontWeight: '600' }}>
                    {i18n.t('map.recenter', 'Recenter')}
                </Text>
            </TouchableOpacity>
        </View>
    );
}
