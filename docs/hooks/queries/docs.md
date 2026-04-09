# Query Hooks Documentation

## app/hooks/queries
- **Description**: This folder is the **"Asynchronous Data Engine"** of the application. It contains specialized hooks built on top of **React Query** that handle the "heavy lifting" of fetching data from the server. These hooks automatically manage loading states, handle errors, and cache results so the website feels lightning-fast.
- **Subfolders**: None
- **Files**:
  - **markets.ts**
    - **Purpose**: Fetches lists of markets and individual market details.
    - **Key Logic**: Uses a simplified **Static Query Key** strategy (`['markets']`, `['market']`) to ensure that data is easily shared across the app without complex ID management.
    - **Code Snippet**:
      ```typescript
      // Simplified query for fetching a single market
      export const useMarketQuery = createQuery({
          queryKey: ['market'],
          fetcher: (id: string) => getMarket(id),
          staleTime: 60000, // Data remains "fresh" for 1 minute
      });
      ```
    - **APIs Used**: **react-query-kit**, **services/api/markets**

  - **orders.ts**
    - **Purpose**: Fetches the live "Order Book" (bids and asks) for a specific token.
    - **Key Logic**: Configures a **High-Frequency Refresh** (every 2 seconds) to keep the trading UI accurately synchronized with the blockchain's liquidity depth.
    - **Code Snippet**:
      ```typescript
      export const useOrderBookQuery = createQuery({
          queryKey: ['orderbook'],
          fetcher: fetchOrderBook,
          refetchInterval: 2000, // Re-fetch every 2 seconds
          staleTime: 1000,
      });
      ```
    - **APIs Used**: **fetch**, **Cache-Control: no-cache**

  - **comments.ts**
    - **Purpose**: Retrieves threaded user conversations.
    - **Key Logic**: Implements a **Smart Fallback** system: if comments are not found for a specific market event, it automatically attempts to find them using a fallback ID (linking events to their parent markets).
    - **APIs Used**: **react-query-kit**, **services/api/markets**

  - **history.ts**
    - **Purpose**: Powers the probability charts on the market pages.
    - **APIs Used**: **react-query-kit**, **fetchOHLCData**
