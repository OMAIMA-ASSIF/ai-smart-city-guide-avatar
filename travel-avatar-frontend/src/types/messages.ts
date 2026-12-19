/**
 * Contrats de messages (miroir de travel-avatar-backend/src/pipeline/messages.py).
 * GELE apres le sprint 0 : toute evolution passe par une pull request relue par les
 * membres concernes ET doit etre repercutee dans messages.py et docs/CONTRACTS.md.
 *
 * Convention : tous les index (etapes, jours) commencent a 0 ; l'interface affiche index + 1.
 */

export const MessageType = {
  // existants dans la base
  SttInterim: 'stt_interim',
  SttFinal: 'stt_final',
  LlmChunk: 'llm_chunk',
  LlmComplete: 'llm_complete',
  GeocodeData: 'geocode_data',
  // backend -> client
  LandmarkResult: 'landmark_result',
  Sources: 'sources',
  ItineraryData: 'itinerary_data',
  StepFocus: 'step_focus',
  StepDone: 'step_done',
  // client -> backend
  ImageChunk: 'image_chunk',
  Preferences: 'preferences',
  StepControl: 'step_control',
} as const;

export type Language = 'fr' | 'en' | 'ar';
export type Gesture = 'point' | 'wave' | 'none';

// ---------------------------------------------------------------- preferences
export interface Accessibility {
  step_free_only: boolean;
  max_walk_km_per_day: number | null;
  rest_breaks: boolean;
}

export interface Preferences {
  city_ids: string[];
  days: number; // 1 a 14
  hours_per_day: number;
  start_time: string; // HH:MM
  interests: string[]; // history, architecture, religion, nature, food, crafts, markets, art, family
  accessibility: Accessibility;
  pace: 'relaxed' | 'normal' | 'fast';
  transport: 'walk' | 'car' | 'taxi' | 'mixed';
  must_see: string[];
  exclude: string[];
  start_point: { lat: number; lng: number } | null;
  language: Language;
}

// ---------------------------------------------------------------- landmark
export interface LandmarkRef {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
}
export interface Candidate {
  id: string;
  name: string;
  score: number;
}
export interface LandmarkResult {
  status: 'recognized' | 'uncertain' | 'unknown';
  landmark: LandmarkRef | null;
  top_k: Candidate[];
  thresholds: { hi: number; lo: number; margin: number };
  latency_ms: number;
  image_id: string | null;
}

// ---------------------------------------------------------------- sources
export interface SourceItem {
  n: number;
  title: string;
  source_url: string;
  license: string;
  lang: string;
  snippet: string;
}
export interface SourcesPayload {
  answer_id: string;
  items: SourceItem[];
}

// ---------------------------------------------------------------- itineraire
export interface PoiRef {
  id: string;
  name: string;
  lat: number;
  lng: number;
  category: string;
  landmark_id?: string | null;
}
export interface Leg {
  mode: string;
  distance_m: number;
  duration_min: number;
}
export interface Step {
  index: number;
  poi: PoiRef;
  arrival: string;
  departure: string;
  visit_minutes: number;
  leg_from_previous: Leg | null;
}
export interface DayPlan {
  day: number;
  city_id: string;
  steps: Step[];
}
export interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: { type: 'LineString' | 'Point'; coordinates: number[] | number[][] };
}
export interface GeoJsonCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}
export interface ItineraryPayload {
  itinerary_id: string;
  summary: {
    days: number;
    total_visit_min: number;
    total_travel_min: number;
    total_distance_km: number;
  };
  days: DayPlan[];
  geojson: GeoJsonCollection; // un LineString par jour (kind: route) + un Point par etape (properties.index)
  warnings: string[];
}
export interface StepFocusPayload {
  itinerary_id: string;
  day: number;
  index: number;
  poi_id: string;
  lat: number;
  lng: number;
  gesture: Gesture;
  speech_id: string;
}
export interface StepDonePayload {
  itinerary_id: string;
  index: number;
}

// ---------------------------------------------------------------- messages du data channel
export interface GeocodeLocation {
  lat: number;
  lng: number;
  name: string;
  desc: string;
}

/** Backend -> client */
export type ServerMessage =
  | { type: typeof MessageType.SttInterim; text?: string }
  | { type: typeof MessageType.SttFinal; text?: string }
  | { type: typeof MessageType.LlmChunk; text: string }
  | { type: typeof MessageType.LlmComplete }
  | { type: typeof MessageType.GeocodeData; locations: GeocodeLocation[] }
  | ({ type: typeof MessageType.LandmarkResult } & LandmarkResult)
  | ({ type: typeof MessageType.Sources } & SourcesPayload)
  | ({ type: typeof MessageType.ItineraryData } & ItineraryPayload)
  | ({ type: typeof MessageType.StepFocus } & StepFocusPayload)
  | ({ type: typeof MessageType.StepDone } & StepDonePayload);

/** Client -> backend */
export type ClientMessage =
  | {
      type: typeof MessageType.ImageChunk;
      session_id: string;
      image_id: string;
      index: number;
      total: number;
      chunk: string;
    }
  | ({ type: typeof MessageType.Preferences } & Preferences)
  | {
      type: typeof MessageType.StepControl;
      action: 'next' | 'previous' | 'repeat' | 'goto';
      index?: number;
    };

const SERVER_TYPES: ReadonlySet<string> = new Set([
  MessageType.SttInterim,
  MessageType.SttFinal,
  MessageType.LlmChunk,
  MessageType.LlmComplete,
  MessageType.GeocodeData,
  MessageType.LandmarkResult,
  MessageType.Sources,
  MessageType.ItineraryData,
  MessageType.StepFocus,
  MessageType.StepDone,
]);

/** Verifie seulement le champ `type` (le routeur de messages ignore les types inconnus). */
export function isServerMessage(value: unknown): value is ServerMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    SERVER_TYPES.has((value as { type: string }).type)
  );
}
