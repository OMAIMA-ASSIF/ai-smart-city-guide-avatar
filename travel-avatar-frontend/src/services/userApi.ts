import type { MeResponse } from '../types/auth';
import api from './api';
import { authService } from './authService';
import type { SaveItineraryPayload, SavedItinerary } from './guideApi';

export type { SavedItinerary };
export type SaveItineraryInput = SaveItineraryPayload;

/** GET /me : profil et statistiques reelles de l'utilisateur connecte. */
export async function getMe(): Promise<MeResponse> {
    return authService.getMe();
}

/** GET /itineraries : itineraires sauvegardes de l'utilisateur connecte. */
export async function listItineraries(): Promise<SavedItinerary[]> {
    const response = await api.get<SavedItinerary[]>('/itineraries');
    return Array.isArray(response.data) ? response.data : [];
}

/** POST /itineraries : sauvegarde un itineraire (titre, preferences et donnees M3). */
export async function saveItinerary(payload: SaveItineraryInput): Promise<SavedItinerary> {
    const response = await api.post<SavedItinerary>('/itineraries', payload);
    return response.data;
}

/** DELETE /itineraries/{id} : supprime un itineraire de l'utilisateur connecte. */
export async function deleteItinerary(itineraryId: number): Promise<void> {
    await api.delete(`/itineraries/${itineraryId}`);
}

export const userApi = {
    getMe,
    listItineraries,
    saveItinerary,
    deleteItinerary,
};

export default userApi;
