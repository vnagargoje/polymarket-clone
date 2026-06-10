SURGE (Polymarket): Technical Documentation for Dynamic Data Fetching

1. System Overview

The SURGE platform is a prediction market interface that dynamically integrates with Polymarket infrastructure to fetch real-time market data.
The platform mirrors Polymarket markets and renders them inside the SURGE UI while maintaining high performance and real-time updates.

SURGE uses two major data sources:

Gamma API
Used for:
• Market discovery
• Market metadata
• Categories
• Outcomes
• Market rules and resolution

CLOB API (Central Limit Order Book)
Used for:
• Live market prices
• Historical price charts
• Order book data (bids & asks)
• Real-time trading values

This architecture allows SURGE to replicate the Polymarket trading experience.


2. Data Fetching Architecture

Platform Architecture

Polymarket Infrastructure
→ Gamma API (Market metadata & discovery)
→ CLOB API (Order book & pricing)
→ WebSocket (Live price updates)
↓
SURGE Data Layer
• Market Loader
• Price History Fetcher
• Order Book Fetcher
↓
SURGE Frontend
• Home Page Market Grid
• Market Details Page
• Multi-Outcome Chart
• Order Book
• Trading Panel
↓
User Interface

This pipeline ensures the platform always displays the latest market information.


3. Data Flow Diagram

Polymarket → SURGE

Polymarket APIs
↓
Market & Outcome Data
↓
SURGE Data Fetch Layer
↓
Processed Market Data
↓
SURGE Frontend Components
↓
Displayed in User Interface


4. API Integrations

4.1 Market & Discovery Data
• Endpoint: https://gamma-api.polymarket.com/events
• Method: GET
• Key Fields Fetching:
  • title: Market headline.
  • image: URL for the market thumbnail.
  • tags: Used for navbar categories (Politics, Crypto, etc.).
  • volume: Total USDC traded.
  • endDate: Market expiration timestamp.
  • description: Full market rules and context.
• UI Location:
  Home Page (Market Cards), Navbar Categories, Market Header.

4.2 Outcomes & Participation Data
• Data Source: Extracted from Gamma event.markets[...] JSON.
• Key Fields Fetching:
  • name: Outcome label (e.g., "Yes", "No", "Candidate Name").
  • price: Probability derived from outcomePrices (0-1).
  • clobTokenId: Unique ID used for live price sync and trading.
  • image: Outcome-specific portrait or logo.
• UI Location:
  Outcomes List (Market Page), Trading Panel.

4.3 Resolution & Rules Data
• Data Source: Gamma API Event Details.
• Fields Fetching:
  • resolutionSource: The official source/URL used to settle the market.
  • rules: Detailed explanation of how the market will resolve.
• UI Location:
  Resolution Tab under the outcomes section.

4.4 Real-time Price Data
• Endpoint: https://clob.polymarket.com/midpoint
• Parameters:
  • token_id
• Sync Logic:
  • The platform polls this API every 15 seconds.
  • Ensures UI prices match the latest blockchain state.
• WebSocket Connection:
  wss://ws-subscriptions-clob.polymarket.com
  • Used for real-time tick updates.
• UI Location:
  • Outcome percentage labels
  • Buy Yes / Buy No buttons
  • Trading panel prices

4.5 Multi-Outcome Chart Data
• Endpoint: https://clob.polymarket.com/prices-history
• Parameters:
  • interval
  • fidelity
  • market (Token ID)
• Logic:
  • Fetches historical price data for multiple outcomes.
  • Data is processed and displayed as multi-line chart.
• Chart Features:
  • Historical probability movement
  • Multiple outcome lines
  • Color-coded outcomes
  • Hover tooltip values
• UI Location:
  • Top Market Chart
  • Graph tab under outcomes

4.6 Order Book Depth
• Endpoint: https://clob.polymarket.com/book
• Parameters:
  • token_id
• Key Fields Fetching:
  • bids: Buy orders (Price, Size).
  • asks: Sell orders (Price, Size).
  • spread: Difference between top bid and top ask.
  • lastPrice: Most recent executed trade price.
• Order Book Columns:
  • Price
  • Shares
  • Total Value
• UI Location:
  • Order Book accordion under each outcome
  • Order Book tab in outcome details


5. UI Components Consuming Dynamic Data

• MarketCard
  • Sync Type: API Polling
  • Frequency: Every 2 seconds

• MarketHeader
  • Sync Type: Static Load
  • Frequency: On Page Load

• MultiOutcomeChart
  • Sync Type: Parallel API Calls
  • Frequency: Every 60 seconds

• OrderBook
  • Sync Type: Targeted API
  • Frequency: Every 15 seconds

• TradePanel
  • Sync Type: API + Local State
  • Frequency: Every 15 seconds

• Navbar Categories
  • Sync Type: Aggregated Tags
  • Cache Duration: 30 minutes

• Resolution Tab
  • Sync Type: Metadata Load
  • Frequency: On Page Load


6. Technical Logic & Implementation

Outcome Alignment (Smart Matching)
• For binary markets (Yes / No), the system performs Smart Matching.
• Process:
  • Fetch live prices for all tokens associated with the market.
  • Compare these prices with Gamma metadata.
  • Assign correct clobTokenId to the matching outcome.
• Result:
  • Trading buttons always execute on the correct token.

Dynamic Trading Panel
• The trading panel calculates payouts dynamically.
• Cost Calculation:
  Units × Midpoint Price
• To Win Calculation:
  (Units × 1) − Cost
• Live Updates:
  • Price updates every 15 seconds.
  • Potential return updates instantly.


7. Search & Trending Navigation

• The search bar is fully dynamic.
• Every search query triggers a live Gamma API request.
• Returns:
  • Most active markets
  • Relevant trending events
  • Category-based results


8. Final Summary

The SURGE platform dynamically integrates with Polymarket infrastructure to provide:
• Market discovery
• Real-time prices
• Multi-outcome charts
• Order book depth
• Live trading panel


---


9. Newly Added APIs & Features

The following APIs and features were added after the initial implementation to extend platform functionality.


9.1 Market Holders API

• Internal Endpoint: GET /api/markets/:id/holders
• Route File: app/routes/api/markets/$id_.holders.tsx

Query Parameters:
  • conditionId — comma-separated condition IDs (0x-prefixed 64-hex)
  • activeClobTokenId — YES token ID for the selected outcome
  • activeNoTokenId — NO token ID for the selected outcome

External API Used:
  https://data-api.polymarket.com/holders?market={conditionId}&limit=20&offset={offset}&minBalance=1

Logic:
  • If conditionId is not passed in, the route self-heals by fetching it from Gamma API using the market ID.
  • For events with many markets (e.g. 40+ candidate markets), condition IDs are batched in groups of 5.
  • All batches fire in parallel. Each batch fetches up to 5 pages (100 holders max).
  • Holders with displayUsernamePublic: false are filtered out (market makers / bots).
  • Results are split into YES and NO groups by token, sorted by amount descending.

Response Format:
  {
    "yes": [{ "rank": 1, "name": "Username", "initials": "UN", "shares": 5000 }],
    "no":  [{ "rank": 1, "name": "Username2", "initials": "U2", "shares": 3000 }]
  }

UI Location:
  Holders tab inside the Comments/Holders section on the market detail page.
  • YES HOLDERS panel (green) — left side
  • NO HOLDERS panel (red) — right side
  • Each panel shows rank, avatar initials, trader name, and share count
  • Vertical scroll for up to 100 holders per panel


9.2 Market Positions API

• Internal Endpoint: GET /api/markets/:id/positions
• Route File: app/routes/api/markets/$id_.positions.tsx

External API Used:
  https://data-api.polymarket.com/v1/market-positions?market={conditionId}&limit=100&sortBy=TOTAL_PNL&sortDirection=DESC

Response Format:
  {
    "yes": [{ "name": "Trader", "avgPrice": 0.45, "pnl": 500.50, "pnlPercent": 5.2, "size": 1000 }],
    "no":  [...]
  }

UI Location:
  Positions tab inside the Comments/Holders section on the market detail page.


9.3 Market Activity API

• Internal Endpoint: GET /api/markets/:id/activity
• Route File: app/routes/api/markets/$id_.activity.tsx

Query Parameters:
  • conditionId, eventId, side (BUY/SELL), limit (default 50), offset

External API Used:
  https://data-api.polymarket.com/trades?limit=50&sortBy=TIMESTAMP&sortDirection=DESC&market={conditionId}

Response Format:
  [
    {
      "id": "txHash",
      "timestamp": 1704067200000,
      "userAddress": "0x...",
      "userName": "username",
      "side": "BUY",
      "size": 100,
      "price": 0.45,
      "usdcSize": 45.00,
      "outcome": "Yes"
    }
  ]

Auto-Refresh:
  • staleTime: 5 seconds
  • refetchInterval: 10 seconds (auto-polls even without user interaction)

UI Location:
  Activity tab inside the Comments/Holders section on the market detail page.


9.4 Related Markets API

• Internal Endpoint: GET /api/markets/:id/related
• Route File: app/routes/api/markets/$id_.related.tsx

External API Used:
  https://gamma-api.polymarket.com/events/{eventId} — fetches sibling markets from the same event.

Logic:
  • Returns up to 4 markets from the same event, excluding the current market.
  • Markets with price <= 0.01 are filtered out (stale/resolved).

UI Location:
  Related Markets section below the trading panel on the market detail page.


9.5 Your Positions Component (Persistence & Refresh Fix)

This component displays active positions for the current market.

Persistence Fix (Implemented):
  • Problem: "Your Positions" disappeared on page refresh because the UI was only matching positions against the URL slug (e.g. btc-updown-5m-1778477100). API positions use numerical market IDs or hex condition IDs.
  • Solution: The component now matches positions against a Set of all valid identifiers:
    • marketId (slug from URL)
    • conditionId (0x hex string from Gamma/CLOB)
    • eventId / id (numerical IDs from API)
    • eventSlug (parent or specific slot slug)

Loading & UX:
  • isLoading Prop: The component now accepts an isLoading flag from usePositionsQuery.
  • Loading State: Shows a spinner/skeleton while fetching data instead of returning null, preventing the section from "flickering" or disappearing during a refresh.
  • Robust Outcome Matching: Handles "YES", "NO", "UP", and "DOWN" outcome strings for color-coding and price derivation.

Behavior:
  • Hidden ONLY when the user has no positions and the API has finished loading.
  • Appears instantly after Buy or Sell via optimistic UI.
  • Shows summary cards: Invested, Current Value, Unrealized P&L.
  • Live price from WebSocket feeds into Current Value and P&L tick-by-tick.

UI Location:
  Below the Comments/Holders/Activity section on the market detail page.


9.6 Stats Bar API

• Internal Endpoint: GET /api/stats
• Route File: app/routes/api/stats.ts

External APIs Used:
  • https://gamma-api.polymarket.com/events — for total market count and volume
  • https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT
  • https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT

Polling: Every 30 seconds from the stats bar component.

UI Location:
  Top stats bar (platform-wide header) — Total Volume, Markets, Traders, BTC price, ETH price.


---


10. Real-Time Data Handling

10.1 Live Price Source

Primary source: WebSocket connection to wss://ws-subscriptions-clob.polymarket.com

Subscription message format:
  { "type": "subscribe", "channel": "market", "token_ids": ["token1", "token2"] }

The WebSocket delivers tick-by-tick price updates for all subscribed token IDs.
These prices feed directly into:
  • Outcome percentage labels
  • Trading panel (Buy YES / Buy NO buttons)
  • Your Positions component (Current Value, Unrealized P&L)


10.2 Fallback Polling (If WebSocket Blocked)

If the WebSocket is geo-blocked or fails, the platform falls back to polling:
  • Endpoint: /api/live-price/{tokenIds} (comma-separated)
  • Interval: Every 15 seconds
  • Auto-reconnect delay: 3 seconds

The live-price route internally tries three CLOB endpoints in priority order:
  1. https://clob.polymarket.com/midpoint
  2. https://clob.polymarket.com/last-trade-price
  3. https://clob.polymarket.com/book (derives midpoint from best bid/ask)


10.3 Order Book Real-Time Updates

  • staleTime: 1 second
  • refetchInterval: 2 seconds
  • Each refetch calls /api/orderbook/{tokenId} → https://clob.polymarket.com/book
  • 8-second request timeout, 3 retry attempts before returning empty orderbook


10.4 UI Update Without Reload

  • React Query manages all server state — no manual refreshes needed.
  • Optimistic updates via Zustand store update the UI synchronously on trade actions.
  • React Query background invalidation syncs with the real API silently 2 seconds after each trade.
  • WebSocket price ticks update component state directly, causing only the affected price labels to re-render (no full page re-render).


10.5 Caching Strategy

Resource               | Stale Time | Refetch Interval | Update Pattern
-----------------------|------------|------------------|------------------
Market Details         | 60s        | None             | On-demand
Market Holders         | 10s        | None             | On tab open
Market Positions       | 10s        | None             | On tab open
Market Activity        | 5s         | 10s              | Auto-poll
Order Book             | 1s         | 2s               | Auto-poll
Live Prices            | N/A        | WebSocket / 15s  | WebSocket + fallback
Related Markets        | 60s        | None             | On-demand
Categories             | 30 min     | None             | On-demand


---


11. Known Issues / Pending Work

11.1 Live Markets Not Fetching (Short-Duration)

  • Markets like "Bitcoin Up or Down - 5 Minutes" are not appearing in the UI.
  • Short-duration (5-minute) live markets come from the /markets endpoint (not /events).
  • The liveCrypto=true flag enables this path, but filtering for active in-window markets
    may be too strict, causing valid markets to be excluded.
  • Status: Under investigation. The fix requires adjusting the time-window matching logic
    in app/routes/api/markets/loader.ts.


11.2 Order Flow Refinement Pending

  • The Buy/Sell execution flow is implemented but needs edge case handling:
    • Insufficient balance confirmation
    • Slippage tolerance UI
    • Failed transaction recovery
    • Partial fill handling
  • Status: Core flow works. Edge cases and confirmation dialogs are pending.


11.3 Positions & Activity Tabs — Partial Data

  • Positions tab renders data from data-api.polymarket.com/v1/market-positions,
    but not all markets return position data (depends on on-chain activity).
  • Activity tab works but does not yet support infinite scroll / load more.
  • Status: Functional for active markets. Enhancement work pending.


11.4 Holders Count Badge Accuracy

  • The Holders count badge in the tab header shows the count only after
    the Holders tab has been clicked (lazy load).
  • Before clicking, the badge is empty.
  • Status: Known trade-off to avoid extra API calls on page load.


11.5 Multi-Market Events — Outcome Switching

  • For large events (40+ candidate markets), switching outcomes triggers a new
    holders/positions API call per outcome change.
  • There is no pre-fetching of adjacent outcomes.
  • Status: Acceptable for now. Pre-fetching can be added as an optimization.


---


12. Future Improvements

12.1 WebSocket Expansion

  • Extend WebSocket subscription to cover order book depth updates.
  • Currently order book polls every 2 seconds — replacing with WebSocket push
    would reduce latency and server load.


12.2 Infinite Scroll for Activity & Holders

  • Activity tab currently loads 50 trades. Add cursor-based pagination with
    "Load More" or infinite scroll.
  • Holders tab loads top 100 per token. Pagination with offset already supported
    by the API — just needs UI wiring.


12.3 Trade Confirmation & Slippage UI

  • Add a confirmation modal before executing trades showing:
    • Expected shares received
    • Price impact
    • Slippage tolerance selector
    • Estimated gas (for on-chain execution)


12.4 Caching Optimization

  • Move category and market list caching to a server-side cache layer (e.g. Redis)
    to reduce repeated Gamma API calls across users.
  • Add stale-while-revalidate pattern for market cards on the home page.


12.5 Short-Duration Market Support

  • Fully support 5-minute / 1-hour resolution markets with a dedicated Live section.
  • Auto-refresh these markets every 30 seconds since they change rapidly.
  • Show a countdown timer on the market card and detail page.


12.6 Performance

  • Implement virtual scrolling for the holders and activity lists when counts exceed 100.
  • Lazy-load chart data only when the chart tab is visible (IntersectionObserver).
  • Memoize outcome price calculations to avoid unnecessary re-renders on WebSocket ticks.
