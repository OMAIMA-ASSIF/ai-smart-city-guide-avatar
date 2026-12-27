/**
 * LeafletMap platform entry point for TypeScript resolution.
 * Metro automatically selects LeafletMap.web.tsx (web) or LeafletMap.native.tsx (iOS/Android).
 */
export { default, MOROCCO_DESTINATIONS } from './LeafletMap.web';
export type { MapDestination, UniversalMapProps } from './LeafletMap.web';
