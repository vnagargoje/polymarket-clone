import { createQuery } from 'react-query-kit';

interface OrderBookEntry {
  price: string;
  size: string;
}

interface OrderBookData {
  bids: OrderBookEntry[];
  asks: OrderBookEntry[];
  market?: string;
  asset_id?: string;
  error?: string;
}

async function fetchOrderBook(tokenId: string): Promise<OrderBookData> {
  const res = await fetch(`/api/orderbook/${tokenId}`, {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!res.ok) throw new Error('Failed to fetch order book');
  return res.json();
}

export const useOrderBookQuery = createQuery({
  queryKey: ['orderbook'],
  fetcher: fetchOrderBook,
  refetchInterval: 2000,
  staleTime: 1000,
});
