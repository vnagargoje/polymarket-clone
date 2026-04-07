import api from './client';
import { Market, Outcome, ApiResponse, Comment } from '~/types';

export const getMarkets = async (params: {
    limit?: number;
    offset?: number;
    category?: string;
    search?: string;
    sortBy?: string;
    liveCrypto?: boolean;
}) => {
    const { data } = await api.get<ApiResponse<Market[]>>('/markets', { params });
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

export const getMarketActivity = async (id: string) => {
    const { data } = await api.get<any[]>(`/markets/${id}/activity`);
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