export type {
  DayPlan, Leg, PoiRef, Preferences, Step, StepFocusPayload,
} from './messages';

import type { ItineraryPayload } from './messages';

export interface Itinerary extends ItineraryPayload {
  constraints_report?: { constraint: string; satisfied: boolean; reason: string }[];
}
