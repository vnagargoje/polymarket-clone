# Routes Documentation — `app/routes/`

This directory defines the pages and routing structure of the application. It utilizes React Router v7's routing model, executing server loaders to gather initialization data and rendering layout trees that correspond to browser URL paths.

---

## 1. Page Routes Overview

### A. Index Page (`_index.tsx`)
- **URL Path**: `/`
- **Purpose**: The core discovery dashboard.
- **Key Logic**:
  - Handles infinite scroll loading for active markets.
  - Implements the top category selector (e.g. politics, crypto, pop culture).
  - Syncs the search inputs and sidebar filters directly with URL search params to support easy bookmarking.
- **Components Renders**: `<CategoryBar />`, `<StatsBar />`, `<SearchBar />`, `<MarketCard />`, `<MarketSidebar />`.
- **Query Hooks**: `useMarketsQuery` (caching and fetching available events from Gamma).

### B. Market Page (`routes/market/$id.tsx`)
- **URL Path**: `/market/:id` or `/event/:slug`
- **Purpose**: The detailed trading center for a single event or a pool of recurring events.
- **Key Logic**:
  - Automatically identifies whether an event is a binary market (standard Yes/No) or a multi-outcome market (e.g. candidate arrays).
  - Handles the outcomes synchronization when real-time updates are received via WebSockets.
- **Component Renders**:
  - `<ContinuousMarketHeader />` or `<MarketHeaderV2 />`
  - `<PriceChart />` or `<MultiOutcomeChart />`
  - `<CommentSection />`, `<MarketHolders />`, `<MarketPositions />`, `<MarketActivity />`
  - `<MarketSidebar />` (the trading panel for placing orders).

### C. Portfolio Page (`routes/portfolio.tsx`)
- **URL Path**: `/portfolio`
- **Purpose**: The user's financial hub.
- **Key Logic**:
  - Loads and aggregates the user's active holdings, calculated net asset values, historical trades, and unrealized profit & loss (PnL).
  - Synchronizes with optimistic positions in the local store to show updates immediately.
- **Component Renders**: `<PortfolioStats />`, `<PortfolioTable />`.
- **APIs Sourced**: `/api/data/positions`, `/api/trades` (via helper `getPositions` and `getUserTrades` utilities).

---

## 2. Dynamic Categories & Subcategories

To support scalable navigation, the folder features nested dynamic categories:
- **`routes/$category.tsx`**: Loads general category-level items (e.g. `/crypto`).
- **`routes/$category.$sub.tsx`**: Narrows items down to subcategories (e.g. `/crypto/prices`).
- **`routes/$category.$sub.$leaf.tsx`**: Focuses on specific timeframe leaves (e.g. `/crypto/prices/5m`).

Each file extracts parameter variables (`params.category`, `params.sub`, `params.leaf`) and feeds them into the markets query engine (`/api/markets`) to filter down the index listings dynamically.
