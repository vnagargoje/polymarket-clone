# React Query Kit Documentation — `app/hooks/queries/`

This directory manages all cache-bound server queries. By wrapping TanStack Query with **React Query Kit**, it provides strongly typed, modular hooks that compile query keys, set custom stale-time defaults, and handle mutations cleanly.

---

## 1. Query Hooks Breakdown

### A. Markets Discovery: `markets.ts`
- **Key Query**: `useMarketsQuery`
- **Parameters**:
  ```typescript
  {
      limit?: number;
      offset?: number;
      category?: string;
      search?: string;
      sortBy?: 'volume' | 'endDate' | 'liquidity' | null;
      timeFilter?: string;
      assetFilter?: string;
      topFilter?: string;
      liveCrypto?: boolean;
      marketType?: 'recurring-live' | 'recurring-pool';
      full24h?: boolean;
  }
  ```
- **Key Logic**: Fetches listings from `/api/markets`. Configures `staleTime: 10,000` (10 seconds) to ensure that the user discovers fresh markets without query spam.
- **Related Hook**: `useCategoriesQuery` fetches vertical labels and icon imagery.

### B. Portfolio & Positions: `portfolio.ts`
- **Key Query**: `usePositionsQuery`
- **Fetcher**: Calls `getPositions(address)` utility.
- **Key Logic**: Fetches open holdings from the server proxy `/api/data/positions`. Default `staleTime: 30,000` (30 seconds) to balance fresh portfolio valuations with RPC efficiency.

### C. Open Orders: `orders.ts`
- **Key Query**: `useOpenOrdersQuery`
- **Fetcher**: Interacts with the `fetchOpenOrders` wrapper inside `useTrading`.
- **Key Logic**: Caches GTC/resting orders that are active on the CLOB book. Updates can trigger the Resting Orders Heartbeat.

### D. Price & Candlestick History: `history.ts`
- **Key Queries**:
  - `useOHLCQuery(symbol, interval, limit)`: Sourced from `/api/binance/klines` to load candlestick charts.
  - `usePriceHistoryQuery(symbol, start, end)`: Queries `/api/crypto/history` to load historical YES/NO probabilities.

### E. Social Comments: `comments.ts`
- **Key Query**: `useCommentsQuery`
- **Fetcher**: Sourced from `/api/comments`.
- **Key Logic**: Fetches discussion boards for parent event entities using standard pagination keys.
