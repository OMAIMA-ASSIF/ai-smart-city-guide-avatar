/**
 * Universal Map Component (Native Implementation)
 * Uses react-native-maps
 */
import i18n from 'i18next';
import React, { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import MapView, { Callout, Marker, PROVIDER_DEFAULT } from 'react-native-maps';

// Morocco destinations with coordinates and translation keys
export const MOROCCO_DESTINATIONS = [
    { id: 1, name: 'Marrakech', lat: 31.6295, lng: -7.9811, descKey: 'destinations.marrakech', color: '#f59e0b', icon: 'sunny' },
    { id: 2, name: 'Fès', lat: 34.0181, lng: -5.0078, descKey: 'destinations.fes', color: '#8b5cf6', icon: 'business' },
    { id: 3, name: 'Chefchaouen', lat: 35.1688, lng: -5.2636, descKey: 'destinations.chefchaouen', color: '#0ea5e9', icon: 'water' },
    { id: 4, name: 'Essaouira', lat: 31.5085, lng: -9.7595, descKey: 'destinations.essaouira', color: '#10b981', icon: 'boat' },
    { id: 5, name: 'Casablanca', lat: 33.5731, lng: -7.5898, descKey: 'destinations.casablanca', color: '#ec4899', icon: 'storefront' },
    { id: 6, name: 'Rabat', lat: 34.0209, lng: -6.8416, descKey: 'destinations.rabat', color: '#6366f1', icon: 'flag' },
    { id: 7, name: 'Tanger', lat: 35.7595, lng: -5.8340, descKey: 'destinations.tangier', color: '#14b8a6', icon: 'compass' },
    { id: 8, name: 'Agadir', lat: 30.4278, lng: -9.5981, descKey: 'destinations.agadir', color: '#f97316', icon: 'umbrella' },
].map(dest => ({
    ...dest,
    get desc() {
        return i18n.t(dest.descKey);
    }
}));

export interface MapDestination {
    id: number | string;
    name: string;
    lat: number;
    lng: number;
    desc?: string;
    color: string;
    icon?: string;
}

export interface UniversalMapProps {
    height?: number | string;
    onMarkerClick?: (destination: MapDestination) => void;
    selectedId?: number | string | null;
    destinations?: MapDestination[];
}

export default function UniversalMap({
    height = 400,
    onMarkerClick,
    selectedId,
    destinations = MOROCCO_DESTINATIONS,
}: UniversalMapProps) {
    const mapRef = useRef<MapView>(null);

    useEffect(() => {
        if (selectedId && mapRef.current) {
            const dest = destinations.find(d => d.id === selectedId);
            if (dest) {
                mapRef.current.animateToRegion({
                    latitude: dest.lat,
                    longitude: dest.lng,
                    latitudeDelta: 0.5,
                    longitudeDelta: 0.5,
                }, 1000);
            }
        }
    }, [selectedId, destinations]);

    return (
        <View style={{ height: typeof height === 'number' ? height : 400, borderRadius: 16, overflow: 'hidden' }}>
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
                {destinations.map((dest) => (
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
                                <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 5 }}>{dest.name}</Text>
                                <Text style={{ fontSize: 12, color: '#666' }}>{dest.desc}</Text>
                                <View style={{ marginTop: 8, backgroundColor: dest.color, padding: 5, borderRadius: 5, alignItems: 'center' }}>
                                    <Text style={{ color: 'white', fontWeight: 'bold' }}>{i18n.t('map.discover')}</Text>
                                </View>
                            </View>
                        </Callout>
                    </Marker>
                ))}
            </MapView>
        </View>
    );
}
