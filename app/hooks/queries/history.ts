import { createQuery } from 'react-query-kit';

export const useSparklineQuery = createQuery({
  queryKey: ['sparkline'],
  fetcher: async (tokenId: string) => {
    if (!tokenId) return null;
    const res = await fetch(`/api/price-history/${tokenId}?interval=all&fidelity=1440`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.history?.map((p: any) => p.p) || null;
  },
  staleTime: 300_000,
});

export const usePriceHistoryQuery = createQuery({
  queryKey: ['price-history'],
  fetcher: async ({ tokenId, interval }: { tokenId: string; interval: string }) => {
    const res = await fetch(`/api/price-history/${tokenId}?interval=${interval}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Failed to fetch price history');
    const data = await res.json();
    if (!data.history || !Array.isArray(data.history)) return [];
    return (data.history as any[]).map(pt => ({
      date: pt.t * 1000,
      price: pt.p,
    }));
  },
  staleTime: 60_000,
});
