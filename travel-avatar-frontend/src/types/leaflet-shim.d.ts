declare module 'leaflet/dist/leaflet.css';

declare module 'leaflet' {
    export type LatLngExpression = [number, number] | { lat: number; lng: number };

    export interface LeafletLayer {
        addTo(target: LeafletMap | LeafletLayerGroup): this;
        remove(): this;
        bindPopup(content: string, options?: Record<string, unknown>): this;
        openPopup(): this;
        setIcon(icon: LeafletDivIcon): this;
        on(event: string, handler: () => void): this;
    }

    export interface LeafletLayerGroup extends LeafletLayer {
        clearLayers(): this;
    }

    export interface LeafletMarker extends LeafletLayer {}
    export interface LeafletPolyline extends LeafletLayer {}
    export interface LeafletDivIcon {}

    export interface LeafletLatLngBounds {
        isValid(): boolean;
    }

    export interface LeafletMap {
        setView(center: LatLngExpression, zoom: number): this;
        flyTo(center: LatLngExpression, zoom: number, options?: { duration?: number }): this;
        fitBounds(
            bounds: LeafletLatLngBounds,
            options?: { padding?: [number, number]; maxZoom?: number }
        ): this;
        remove(): void;
    }

    export interface LeafletStatic {
        map(container: HTMLElement, options?: Record<string, unknown>): LeafletMap;
        tileLayer(url: string, options?: Record<string, unknown>): LeafletLayer;
        control: {
            zoom(options?: Record<string, unknown>): LeafletLayer;
            attribution(options?: Record<string, unknown>): LeafletLayer;
        };
        layerGroup(): LeafletLayerGroup;
        marker(latlng: LatLngExpression, options?: Record<string, unknown>): LeafletMarker;
        polyline(latlngs: LatLngExpression[], options?: Record<string, unknown>): LeafletPolyline;
        divIcon(options: Record<string, unknown>): LeafletDivIcon;
        latLngBounds(latlngs: LatLngExpression[]): LeafletLatLngBounds;
    }

    const L: LeafletStatic;
    export default L;
}
