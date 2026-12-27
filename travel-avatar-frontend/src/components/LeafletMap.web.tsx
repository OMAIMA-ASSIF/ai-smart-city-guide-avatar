/**
 * Universal Map Component (Web Implementation)
 * Uses Leaflet via DOM
 */
import i18n from 'i18next';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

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
    destinations = MOROCCO_DESTINATIONS
}: UniversalMapProps) {
    const mapRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<any>(null);
    const markersRef = useRef<any[]>([]);
    const [isLoaded, setIsLoaded] = useState(false);

    // Effect to handle destinations updates
    useEffect(() => {
        if (!mapInstanceRef.current || !isLoaded) return;

        const map = mapInstanceRef.current;
        const L = (window as any).L;
        if (!L) return;

        // Clear existing markers
        markersRef.current.forEach(({ marker }) => marker.remove());
        markersRef.current = [];

        // Add new markers from props
        destinations.forEach((dest) => {
            const isSelected = selectedId === dest.id;
            const marker = L.marker([dest.lat, dest.lng], {
                icon: createMarkerIcon(dest.color, isSelected, L),
            }).addTo(map);

            markersRef.current.push({ marker, dest });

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

        // Fit bounds if multiple or fly to if single
        if (destinations.length === 1) {
            map.flyTo([destinations[0].lat, destinations[0].lng], 13, { duration: 1.5 });
        } else if (destinations.length > 1) {
            const bounds = L.latLngBounds(destinations.map(d => [d.lat, d.lng]));
            map.fitBounds(bounds, { padding: [50, 50] });
        }

    }, [destinations, isLoaded, selectedId, onMarkerClick]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        // Dynamically load Leaflet CSS
        const linkId = 'leaflet-css';
        if (!document.getElementById(linkId)) {
            const link = document.createElement('link');
            link.id = linkId;
            link.rel = 'stylesheet';
            link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
            document.head.appendChild(link);
        }

        // Dynamically load Leaflet JS
        const scriptId = 'leaflet-js';
        const existingScript = document.getElementById(scriptId);

        const initMap = () => {
            if (!mapRef.current || mapInstanceRef.current) return;

            const L = (window as any).L;
            if (!L) return;

            // Create map centered on Morocco
            const map = L.map(mapRef.current, {
                zoomControl: false,
                attributionControl: false,
            }).setView([32.5, -6.5], 6);

            // Add dark-themed tile layer (Stadia Dark)
            // Fallback to CartoDB Dark Matter if Stadia fails or requires key
            L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
                subdomains: 'abcd',
                maxZoom: 19
            }).addTo(map);

            // Add custom zoom control
            L.control.zoom({ position: 'bottomright' }).addTo(map);

            // Add attribution
            L.control.attribution({ position: 'bottomleft', prefix: false })
                .addTo(map);

            // Initial markers render will happen in the accommodations effect

            mapInstanceRef.current = map;
            setIsLoaded(true);
        };

        if (existingScript) {
            if ((window as any).L) {
                setTimeout(initMap, 100);
            } else {
                existingScript.addEventListener('load', initMap);
            }
        } else {
            const script = document.createElement('script');
            script.id = scriptId;
            script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
            script.onload = () => setTimeout(initMap, 100);
            document.head.appendChild(script);
        }

        return () => {
            if (mapInstanceRef.current) {
                mapInstanceRef.current.remove();
                mapInstanceRef.current = null;
                markersRef.current = [];
            }
        };
    }, []);

    // Update markers and fly to selected
    useEffect(() => {
        if (!mapInstanceRef.current || !isLoaded) return;

        const map = mapInstanceRef.current;
        const L = (window as any).L;
        if (!L) return;

        // Update marker icons
        markersRef.current.forEach(({ marker, dest }) => {
            const isSelected = selectedId === dest.id;
            marker.setIcon(createMarkerIcon(dest.color, isSelected, L));
        });

        // Fly to selected
        if (selectedId) {
            const dest = destinations.find(d => d.id === selectedId);
            if (dest) {
                map.flyTo([dest.lat, dest.lng], 9, { duration: 1.2 });
            }
        }
    }, [selectedId, isLoaded, destinations]);

    return (
        <View style={{ position: 'relative', height: typeof height === 'string' ? '100%' : height }}>
            <div
                ref={mapRef as any}
                style={{
                    height: '100%',
                    width: '100%',
                    borderRadius: 16,
                    overflow: 'hidden',
                    backgroundColor: '#0f172a',
                }}
            />
            {!isLoaded && (
                <View
                    style={{
                        position: 'absolute',
                        top: 0, left: 0, right: 0, bottom: 0,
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
                    /* Premium dark theme for Leaflet controls */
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
                    
                    /* Attribution */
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
                    
                    /* Premium popup */
                    .premium-popup .leaflet-popup-content-wrapper {
                        background: rgba(30, 41, 59, 0.95) !important;
                        border-radius: 16px !important;
                        box-shadow: 0 20px 40px rgba(0,0,0,0.5), 0 0 30px rgba(14, 165, 233, 0.1) !important;
                        border: 1px solid rgba(71, 85, 105, 0.4) !important;
                        backdrop-filter: blur(12px);
                        padding: 0 !important;
                    }
                    .premium-popup .leaflet-popup-content {
                        margin: 0 !important;
                        min-width: 180px;
                    }
                    .premium-popup .leaflet-popup-tip {
                        background: rgba(30, 41, 59, 0.95) !important;
                        border: none !important;
                        box-shadow: none !important;
                    }
                    
                    /* Custom marker animation */
                    .marker-container {
                        animation: markerPulse 2s ease-in-out infinite;
                    }
                    .marker-selected {
                        animation: markerBounce 0.5s ease-out;
                    }
                    @keyframes markerPulse {
                        0%, 100% { transform: scale(1); }
                        50% { transform: scale(1.05); }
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

// Create custom marker icon
function createMarkerIcon(color: string, isSelected: boolean, L: any) {
    const size = isSelected ? 40 : 32;
    return L.divIcon({
        className: 'custom-marker',
        html: `
            <div class="marker-container ${isSelected ? 'marker-selected' : ''}" style="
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
                    width: ${size * 0.4}px;
                    height: ${size * 0.4}px;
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

// Create popup content
function createPopupContent(dest: MapDestination) {
    const discoverText = i18n.t('map.discover');
    return `
        <div style="padding: 16px;">
            <div style="
                display: flex;
                align-items: center;
                margin-bottom: 8px;
            ">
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
                    <div style="
                        font-family: system-ui, -apple-system, sans-serif;
                        font-weight: 600;
                        font-size: 15px;
                        color: white;
                    ">${dest.name}</div>
                    <div style="
                        font-family: system-ui, -apple-system, sans-serif;
                        font-size: 12px;
                        color: #94a3b8;
                    ">${dest.desc || ''}</div>
                </div>
            </div>

            
            <a href="https://www.google.com/maps/search/?api=1&query=${dest.lat},${dest.lng}" 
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
                transition: all 0.2s;
            " onmouseover="this.style.background='rgba(255, 255, 255, 0.15)'; this.style.color='white'"
               onmouseout="this.style.background='rgba(255, 255, 255, 0.1)'; this.style.color='#94a3b8'">
                Open in Google Maps ↗
            </a>
        </div>
    `;
}
