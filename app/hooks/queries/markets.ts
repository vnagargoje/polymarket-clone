import { createQuery } from 'react-query-kit';
import { getMarket, getMarkets, getMarketOutcomes, getMarketHolders, getMarketPositions, getMarketActivity, getRelatedMarkets } from '~/services/api/markets';
import { fetchOHLCData, fetchCryptoPrice, fetchCryptoPriceHistory } from '~/services/api/prices';

export const useMarketsQuery = createQuery({
  queryKey: ['markets'],
  fetcher: (params: any) => getMarkets(params),
});

export const useMarketQuery = createQuery({
  queryKey: ['market'],
  fetcher: (id: string) => getMarket(id),
  staleTime: 2000,
});

export const useMarketOutcomesQuery = createQuery({
  queryKey: ['outcomes'],
  fetcher: (id: string) => getMarketOutcomes(id),
  staleTime: 2000,
});

interface OHLCParams {
  symbol: string;
  interval?: string;
  limit?: number;
  startTimeMs?: number;
  endTimeMs?: number;
}

export const useOHLCQuery = createQuery({
  queryKey: ['ohlc'],
  fetcher: (params: OHLCParams) => fetchOHLCData(params.symbol, params.interval, params.limit, params.startTimeMs, params.endTimeMs),
});

export const useMarketHoldersQuery = createQuery({
  queryKey: ['market-holders'],
  fetcher: (params: { id: string; yesToken?: string; noToken?: string; conditionId?: string; activeClobTokenId?: string; activeNoTokenId?: string }) => getMarketHolders(params),
  staleTime: 10000,
});

export const useMarketPositionsQuery = createQuery({
  queryKey: ['market-positions'],
  fetcher: (params: { id: string; conditionId?: string; activeClobTokenId?: string; activeNoTokenId?: string }) => getMarketPositions(params),
  staleTime: 10000,
});

export const useMarketActivityQuery = createQuery({
  queryKey: ['market-activity'],
  fetcher: (params: { id: string; eventId?: string; conditionId?: string; side?: string; limit?: number; offset?: number }) => getMarketActivity(params),
  staleTime: 15000,
  refetchInterval: 15000, // Auto-refresh every 15 seconds
  refetchIntervalInBackground: false,
});

export const useRelatedMarketsQuery = createQuery({
  queryKey: ['related-markets'],
  fetcher: (params: { id: string; eventId?: string }) => getRelatedMarkets(params),
  staleTime: 5000,
});

// ── Polymarket Oracle Price Hooks (Chainlink) ────────────────────────────

interface CryptoPriceParams {
  symbol: string;
  eventStartTime: string;
  variant?: string;
}

export const useCryptoPriceQuery = createQuery({
  queryKey: ['crypto-price'],
  fetcher: (params: CryptoPriceParams) =>
    fetchCryptoPrice(params.symbol, params.eventStartTime, params.variant),
});

interface CryptoPriceHistoryParams {
  symbol: string;
  eventStartTime: string;
  eventEndTime?: string;
}

export const useCryptoPriceHistoryQuery = createQuery({
  queryKey: ['crypto-price-history'],
  fetcher: (params: CryptoPriceHistoryParams) =>
    fetchCryptoPriceHistory(params.symbol, params.eventStartTime, params.eventEndTime),
});
