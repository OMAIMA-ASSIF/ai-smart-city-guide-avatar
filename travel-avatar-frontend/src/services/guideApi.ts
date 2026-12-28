import type { Itinerary } from '../types/itinerary';
import type {
    GeoJsonCollection,
    LandmarkResult,
    Language,
    PoiRef,
    Preferences,
    SourcesPayload,
} from '../types/messages';
import api from './api';

export interface CatalogPoi extends PoiRef {
    city_id?: string;
    tags?: string[];
    description?: string;
}

export interface LandmarkCatalogItem {
    id: string;
    name: Record<string, string>;
    city_id: string;
    lat: number;
    lng: number;
    type: string;
}

export interface LandmarkDetail extends LandmarkCatalogItem {
    aliases?: string[];
    wikidata_id?: string | null;
}

export interface SaveItineraryPayload {
    title: string;
    preferences: Preferences;
    itinerary: Itinerary;
}

export interface SavedItinerary {
    id: number;
    title: string;
    preferences: Preferences;
    itinerary: Itinerary;
    created_at: string;
}

export interface IdentifyLandmarkOptions {
    lang?: Language;
    imageId?: string;
    status?: LandmarkResult['status'];
}

export interface SearchKnowledgeOptions {
    lang?: Language;
    landmarkId?: string;
    k?: number;
}

/**
 * REST client for guide features (M1 landmark, M2 knowledge, M3 itinerary/POIs/routes,
 * and M5 saved itineraries). Reuses the shared JWT-authenticated Axios instance.
 */
class GuideApiService {
    async generateItinerary(preferences: Preferences, startDate?: string): Promise<Itinerary> {
        const response = await api.post<Itinerary>('/api/itinerary', preferences, {
            params: startDate ? { start_date: startDate } : undefined,
        });
        return response.data;
    }

    async getPois(params?: { city_id?: string; tag?: string }): Promise<CatalogPoi[]> {
        const response = await api.get<{ items: CatalogPoi[] }>('/api/pois', { params });
        return response.data.items;
    }

    async getRoute(
        origin: string,
        destination: string,
        mode: Preferences['transport'] = 'walk'
    ): Promise<GeoJsonCollection> {
        const response = await api.get<GeoJsonCollection>('/api/route', {
            params: { from: origin, to: destination, mode },
        });
        return response.data;
    }

    async listLandmarks(): Promise<LandmarkCatalogItem[]> {
        const response = await api.get<{ items: LandmarkCatalogItem[] }>('/api/landmark');
        return response.data.items;
    }

    async getLandmark(landmarkId: string): Promise<LandmarkDetail> {
        const response = await api.get<LandmarkDetail>(
            `/api/landmark/${encodeURIComponent(landmarkId)}`
        );
        return response.data;
    }

    async identifyLandmark(
        imageBase64: string,
        options?: IdentifyLandmarkOptions
    ): Promise<LandmarkResult> {
        const response = await api.post<LandmarkResult>(
            '/api/landmark/identify',
            {
                image: imageBase64,
                ...(options?.imageId ? { image_id: options.imageId } : {}),
            },
            {
                params: {
                    lang: options?.lang,
                    image_id: options?.imageId,
                    status: options?.status,
                },
            }
        );
        return response.data;
    }

    async searchKnowledge(
        query: string,
        options?: SearchKnowledgeOptions
    ): Promise<SourcesPayload> {
        const response = await api.get<SourcesPayload>('/api/knowledge/search', {
            params: {
                q: query,
                lang: options?.lang,
                landmark_id: options?.landmarkId,
                k: options?.k,
            },
        });
        return response.data;
    }

    async listKnowledgeSources(): Promise<Record<string, string>[]> {
        const response = await api.get<{ items: Record<string, string>[] }>(
            '/api/knowledge/sources'
        );
        return response.data.items;
    }

    async listSavedItineraries(): Promise<SavedItinerary[]> {
        const response = await api.get<SavedItinerary[]>('/itineraries');
        return response.data;
    }

    async saveItinerary(payload: SaveItineraryPayload): Promise<SavedItinerary> {
        const response = await api.post<SavedItinerary>('/itineraries', payload);
        return response.data;
    }

    async deleteSavedItinerary(itineraryId: number): Promise<void> {
        await api.delete(`/itineraries/${itineraryId}`);
    }
}

export const guideApi = new GuideApiService();
export default guideApi;
