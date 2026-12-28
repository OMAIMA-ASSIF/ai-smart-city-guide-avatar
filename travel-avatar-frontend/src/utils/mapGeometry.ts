import type { Itinerary } from '../types/itinerary';
import type {
    GeocodeLocation,
    LandmarkResult,
    Step,
    StepFocusPayload,
} from '../types/messages';

export const DAY_COLORS = [
    '#0ea5e9', // Day 1 - Sky
    '#8b5cf6', // Day 2 - Violet
    '#f59e0b', // Day 3 - Amber
    '#10b981', // Day 4 - Emerald
    '#ec4899', // Day 5 - Pink
    '#f97316', // Day 6 - Orange
    '#14b8a6', // Day 7 - Teal
] as const;

export type StepVisualState = 'upcoming' | 'active' | 'completed';

export interface DayRoute {
    day: number;
    color: string;
    positions: [number, number][]; // [lat, lng] order for Leaflet / maps
}

export interface FlattenedStep {
    day: number;
    city_id: string;
    step: Step;
    color: string;
}

export interface NavigationTargets {
    totalSteps: number;
    currentIndex: number | null;
    canPrevious: boolean;
    canNext: boolean;
    canRepeat: boolean;
}

export interface MinimalPoint {
    lat: number;
    lng: number;
}

export function getDayColor(dayIndex: number): string {
    const safeIndex = Number.isFinite(dayIndex) && dayIndex >= 0 ? Math.floor(dayIndex) : 0;
    return DAY_COLORS[safeIndex % DAY_COLORS.length];
}

export function formatCityLabel(cityId: string): string {
    return cityId
        .split('-')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

/**
 * Determines visual state for a step using global 0-based step index.
 * Active takes precedence over completed so repeating a completed step highlights it.
 */
export function getStepVisualState(
    stepIndex: number,
    activeStep: StepFocusPayload | null,
    completedStepIndices: number[]
): StepVisualState {
    if (activeStep && activeStep.index === stepIndex) {
        return 'active';
    }
    if (completedStepIndices.includes(stepIndex)) {
        return 'completed';
    }
    return 'upcoming';
}

function isValidCoordPair(coord: unknown): coord is [number, number] {
    return (
        Array.isArray(coord) &&
        coord.length >= 2 &&
        typeof coord[0] === 'number' &&
        typeof coord[1] === 'number' &&
        Number.isFinite(coord[0]) &&
        Number.isFinite(coord[1])
    );
}

/**
 * Extracts per-day polylines from GeoJSON LineString features (converting [lng, lat] -> [lat, lng]).
 * Falls back to connecting a day's step coordinates when a matching GeoJSON LineString is absent.
 */
export function extractDayRoutes(itinerary: Itinerary): DayRoute[] {
    const routeByDay = new Map<number, [number, number][]>();

    const features = itinerary.geojson?.features ?? [];
    for (const feature of features) {
        if (feature.geometry?.type !== 'LineString') continue;
        const rawCoords = feature.geometry.coordinates;
        if (!Array.isArray(rawCoords)) continue;

        const positions: [number, number][] = [];
        for (const coord of rawCoords) {
            if (isValidCoordPair(coord)) {
                // GeoJSON uses [lng, lat]; Leaflet requires [lat, lng]
                positions.push([coord[1], coord[0]]);
            }
        }
        if (positions.length < 2) continue;

        const rawDay = feature.properties?.day;
        const day =
            typeof rawDay === 'number' && Number.isInteger(rawDay) && rawDay >= 0
                ? rawDay
                : 0;
        const existing = routeByDay.get(day);
        if (existing) {
            existing.push(...positions);
        } else {
            routeByDay.set(day, positions);
        }
    }

    // Fallback for any day with >= 2 steps that lacked a GeoJSON LineString
    for (const dayPlan of itinerary.days) {
        if (!routeByDay.has(dayPlan.day) && dayPlan.steps.length >= 2) {
            const positions: [number, number][] = dayPlan.steps.map((step) => [
                step.poi.lat,
                step.poi.lng,
            ]);
            routeByDay.set(dayPlan.day, positions);
        }
    }

    return Array.from(routeByDay.entries())
        .sort(([a], [b]) => a - b)
        .map(([day, positions]) => ({
            day,
            color: getDayColor(day),
            positions,
        }));
}

/**
 * Flattens multi-day itinerary steps preserving each step's global 0-based `index`.
 */
export function flattenItinerarySteps(itinerary: Itinerary): FlattenedStep[] {
    const result: FlattenedStep[] = [];
    for (const dayPlan of itinerary.days) {
        const color = getDayColor(dayPlan.day);
        for (const step of dayPlan.steps) {
            result.push({
                day: dayPlan.day,
                city_id: dayPlan.city_id,
                step,
                color,
            });
        }
    }
    return result;
}

/**
 * Collects [lat, lng] coordinates across active map layers for bounds fitting and recentering.
 */
export function collectMapBoundsPoints(params: {
    itinerary?: Itinerary | null;
    landmarkResult?: LandmarkResult | null;
    geocodeLocations?: GeocodeLocation[];
    destinations?: MinimalPoint[];
}): [number, number][] {
    const points: [number, number][] = [];

    if (params.itinerary) {
        for (const route of extractDayRoutes(params.itinerary)) {
            points.push(...route.positions);
        }
        for (const item of flattenItinerarySteps(params.itinerary)) {
            points.push([item.step.poi.lat, item.step.poi.lng]);
        }
    }

    if (
        params.landmarkResult?.status === 'recognized' &&
        params.landmarkResult.landmark
    ) {
        points.push([
            params.landmarkResult.landmark.lat,
            params.landmarkResult.landmark.lng,
        ]);
    }

    if (params.geocodeLocations?.length) {
        for (const loc of params.geocodeLocations) {
            points.push([loc.lat, loc.lng]);
        }
    }

    if (points.length === 0 && params.destinations?.length) {
        for (const dest of params.destinations) {
            points.push([dest.lat, dest.lng]);
        }
    }

    return points.filter(
        ([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng)
    );
}

/**
 * Computes guided tour button availability across single- or multi-day itineraries.
 * Respects global 0-based step indices matching the backend narrator.
 */
export function computeNavigationTargets(
    itinerary: Itinerary | null,
    activeStep: StepFocusPayload | null
): NavigationTargets {
    if (!itinerary) {
        return {
            totalSteps: 0,
            currentIndex: null,
            canPrevious: false,
            canNext: false,
            canRepeat: false,
        };
    }

    const totalSteps = flattenItinerarySteps(itinerary).length;
    if (totalSteps === 0) {
        return {
            totalSteps: 0,
            currentIndex: null,
            canPrevious: false,
            canNext: false,
            canRepeat: false,
        };
    }

    const currentIndex =
        activeStep && activeStep.itinerary_id === itinerary.itinerary_id
            ? activeStep.index
            : null;

    if (currentIndex === null) {
        return {
            totalSteps,
            currentIndex: null,
            canPrevious: false,
            canNext: true,
            canRepeat: false,
        };
    }

    return {
        totalSteps,
        currentIndex,
        canPrevious: currentIndex > 0,
        canNext: currentIndex < totalSteps - 1,
        canRepeat: currentIndex >= 0 && currentIndex < totalSteps,
    };
}
