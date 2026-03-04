import api from './client';
import { Market, Outcome, ApiResponse } from '~/types';

// Environment flag to force mock data is REMOVED. We now use the local API route.

export const getMarkets = async (params: {
    limit?: number;
    offset?: number;
    category?: string;
    search?: string;
    sortBy?: string;
}) => {
    // Call our own Next.js API route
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

// export const getMarketOutcomes = async (id: string) => {
//     const { data } = await api.get(`/markets/${id}`);
//     return data.outcomes;
// };
export const getMarketOutcomes = async (id: string): Promise<Outcome[]> => {
    const { data } = await api.get<Market>(`/markets/${id}`);
    return data.outcomes;
};