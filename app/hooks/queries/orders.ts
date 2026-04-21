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
  // Order books still update via the CLOB websocket book/price_change events
  // for the subscribed asset. This REST poll is a safety net only — slow it
  // down to reduce overlapping network traffic on the market page.
  refetchInterval: 4000,
  refetchIntervalInBackground: false,
  staleTime: 2000,
});
