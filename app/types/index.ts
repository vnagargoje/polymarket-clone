export interface Market {
    id: string;
    title: string;
    description: string;
    category: string;
    volume: number;
    endDate: string; // ISO date string
    outcomes: Outcome[];
    active: boolean;
    image?: string;
    clobTokenIds?: string[];
    resolutionSource?: string;
    rules?: string;
    percentChange?: number;
}

export interface Outcome {
    id: string;
    name: string;
    price: number; // Probability (0-1)
    volume: number;
    image?: string;
    clobTokenId?: string; // CLOB token ID for live price fetching
    percentChange?: number;
}

export interface MarketFilter {
    category?: string;
    search?: string;
    sortBy?: 'volume' | 'endDate' | 'liquidity';
    sortDirection?: 'asc' | 'desc';
}

export interface ApiResponse<T> {
    data: T;
    meta?: {
        total: number;
        page: number;
        limit: number;
        hasMore?: boolean;
    };
}
