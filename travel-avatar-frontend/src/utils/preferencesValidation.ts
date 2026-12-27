import type { Language, Preferences } from '../types/messages';

export const CATALOG_CITIES = [
    'marrakech',
    'fes',
    'rabat',
    'casablanca',
    'chefchaouen',
    'meknes',
] as const;

export const INTEREST_OPTIONS = [
    'history',
    'architecture',
    'religion',
    'nature',
    'food',
    'crafts',
    'markets',
    'art',
    'family',
] as const;

export const PACE_OPTIONS: readonly Preferences['pace'][] = ['relaxed', 'normal', 'fast'];
export const TRANSPORT_OPTIONS: readonly Preferences['transport'][] = [
    'walk',
    'car',
    'taxi',
    'mixed',
];

export interface PreferencesFormValues {
    city_ids: string[];
    days: string;
    hours_per_day: string;
    start_time: string;
    interests: string[];
    pace: Preferences['pace'];
    transport: Preferences['transport'];
    step_free_only: boolean;
    rest_breaks: boolean;
    max_walk_km_per_day: string;
    language: Language;
}

export const DEFAULT_PREFERENCES_FORM: PreferencesFormValues = {
    city_ids: ['marrakech'],
    days: '1',
    hours_per_day: '6',
    start_time: '09:00',
    interests: ['history', 'architecture'],
    pace: 'normal',
    transport: 'walk',
    step_free_only: false,
    rest_breaks: false,
    max_walk_km_per_day: '',
    language: 'fr',
};

export interface PreferencesValidationResult {
    valid: boolean;
    errors: Record<string, string>;
    payload?: Preferences;
}

const CLOCK_TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const VALID_CITIES = new Set<string>(CATALOG_CITIES);

export function validatePreferencesForm(
    values: PreferencesFormValues
): PreferencesValidationResult {
    const errors: Record<string, string> = {};

    const uniqueCities = Array.from(new Set(values.city_ids.map((c) => c.trim()).filter(Boolean)));
    if (uniqueCities.length === 0) {
        errors.city_ids = 'Select at least one city.';
    } else if (uniqueCities.some((city) => !VALID_CITIES.has(city))) {
        errors.city_ids = 'One or more selected cities are not in the catalog.';
    }

    const daysNum = Number(values.days);
    if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 14) {
        errors.days = 'Days must be a whole number between 1 and 14.';
    }

    const hoursNum = Number(values.hours_per_day);
    if (!Number.isFinite(hoursNum) || hoursNum <= 0 || hoursNum > 16) {
        errors.hours_per_day = 'Hours per day must be greater than 0 and at most 16.';
    }

    const startTime = values.start_time.trim();
    if (!CLOCK_TIME_RE.test(startTime)) {
        errors.start_time = 'Start time must use 24-hour HH:MM format (e.g., 09:00).';
    }

    const walkRaw = values.max_walk_km_per_day.trim();
    let maxWalkKm: number | null = null;
    if (walkRaw.length > 0) {
        const parsedWalk = Number(walkRaw);
        if (!Number.isFinite(parsedWalk) || parsedWalk < 0) {
            errors.max_walk_km_per_day = 'Max walking distance must be 0 or greater.';
        } else {
            maxWalkKm = parsedWalk;
        }
    }

    if (Object.keys(errors).length > 0) {
        return { valid: false, errors };
    }

    const payload: Preferences = {
        city_ids: uniqueCities,
        days: daysNum,
        hours_per_day: hoursNum,
        start_time: startTime,
        interests: Array.from(new Set(values.interests)),
        accessibility: {
            step_free_only: values.step_free_only,
            max_walk_km_per_day: maxWalkKm,
            rest_breaks: values.rest_breaks,
        },
        pace: values.pace,
        transport: values.transport,
        must_see: [],
        exclude: [],
        start_point: null,
        language: values.language,
    };

    return { valid: true, errors: {}, payload };
}
