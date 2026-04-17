import api from './client';
import { Market, Outcome, ApiResponse, Comment } from '~/types';

/** Unified response from /api/markets that includes both cards and sidebar */
export interface UnifiedMarketsResponse {
    data: Market[];
    meta: {
        total: number;
        hasMore: boolean;
        page: number;
        limit: number;
    };
    sidebar: {
        timeFilters: any[];
        topicFilters: any[];
        totalCount: number;
    };
}

export const getMarkets = async (params: {
    limit?: number;
    offset?: number;
    category?: string;
    search?: string;
    sortBy?: string;
    liveCrypto?: boolean;
    timeFilter?: string;
    assetFilter?: string;
}): Promise<UnifiedMarketsResponse> => {
    const { data } = await api.get<UnifiedMarketsResponse>('/markets', { params });
    return data;
};

export const getCategories = async () => {
    const { data } = await api.get<{ label: string, slug: string }[]>('/categories');
    return data;
};

export const getMarket = async (id: string) => {
    const { data } = await api.get<Market>(`/markets/${id}`);
    return data;
};

export const getMarketOutcomes = async (id: string): Promise<Outcome[]> => {
    const { data } = await api.get<Market>(`/markets/${id}`);
    return data.outcomes;
};

export const getMarketHolders = async ({ id, yesToken, noToken, conditionId, activeClobTokenId, activeNoTokenId }: { id: string; yesToken?: string; noToken?: string; conditionId?: string; activeClobTokenId?: string; activeNoTokenId?: string }) => {
    const params: Record<string, string> = {};
    if (yesToken) params.yesToken = yesToken;
    if (noToken) params.noToken = noToken;
    if (conditionId) params.conditionId = conditionId;
    if (activeClobTokenId) params.activeClobTokenId = activeClobTokenId;
    if (activeNoTokenId) params.activeNoTokenId = activeNoTokenId;
    const { data } = await api.get<{ yes: any[]; no: any[] }>(`/markets/${id}/holders`, { params });
    return data;
};

export const getMarketPositions = async ({ id, conditionId, activeClobTokenId, activeNoTokenId }: { id: string; conditionId?: string; activeClobTokenId?: string; activeNoTokenId?: string }) => {
    const params: Record<string, string> = {};
    if (conditionId) params.conditionId = conditionId;
    if (activeClobTokenId) params.activeClobTokenId = activeClobTokenId;
    if (activeNoTokenId) params.activeNoTokenId = activeNoTokenId;
    const { data } = await api.get<{ yes: any[]; no: any[] }>(`/markets/${id}/positions`, { params });
    return data;
};

export const getMarketActivity = async ({ id, eventId, conditionId, side, limit, offset }: { id: string; eventId?: string; conditionId?: string; side?: string; limit?: number; offset?: number }) => {
    const params: Record<string, string> = {};
    if (eventId) params.eventId = eventId;
    if (conditionId) params.conditionId = conditionId;
    if (side) params.side = side;
    if (limit) params.limit = limit.toString();
    if (offset) params.offset = offset.toString();
    const { data } = await api.get<any[]>(`/markets/${id}/activity`, { params });
    return data;
};

export const getComments = async (params: {
    parent_entity_id: string;
    parent_entity_type?: 'Event' | 'Series' | 'market';
    limit?: number;
    offset?: number;
}) => {
    const { data } = await api.get<Comment[]>('/comments', { params });
    return data;
};

export const getRelatedMarkets = async ({ id, eventId }: { id: string; eventId?: string }) => {
    const params: Record<string, string> = {};
    if (eventId) params.eventId = eventId;
    const { data } = await api.get<any[]>(`/markets/${id}/related`, { params });
    return data;
};

// DEPRECATED: sidebar-filters endpoint is no longer the primary source.
// Sidebar data now comes embedded in the /markets response.
// Keeping this for backward compatibility only.
export const getSidebarFilters = async (params: { category?: string; search?: string }) => {
    const { data } = await api.get<{
        timeFilters: any[];
        topicFilters: any[];
        totalCount: number;
    }>('/sidebar-filters', { params });
    return data;
};