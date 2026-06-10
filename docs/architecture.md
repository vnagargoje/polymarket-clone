# System Architecture

This document provides a deep dive into the high-performance system architecture of the prediction market platform. The platform interfaces with the **Polygon blockchain** and **Polymarket's Central Limit Order Book (CLOB) V2** to allow users to trade outcomes using `pUSD` (Polymarket USD).

---

## 1. The Technology Stack

- **Framework**: **React Router v7** handling Server-Side Rendering (SSR) to optimize page load speeds, SEO metadata, and data loading performance.
- **Styling**: **Tailwind CSS** with a custom design system configured for a dark glassmorphism aesthetic.
- **Blockchain Interface**: **Wagmi & Viem** for Web3 provider abstraction, smart contract interactions, and EIP-712 structured data signing.
- **State Management**:
  - **Zustand**: Handles persistent state (such as user credentials, proxy wallets, search history, and sidebar states) using localStorage persistence.
  - **React Query Kit**: A wrapper for TanStack Query, offering typed queries and mutations for caching, automatic polling, and background data syncing.
- **HTTP client**: **xior** for robust, timeout-configured, interceptor-enabled HTTP client actions.
- **Data Validation**: **Zod** to validate external payloads before committing them to the state.

---

## 2. Layered Architecture

The application is strictly modularized to isolate side effects and maintain a clean separation of concerns:

```
┌────────────────────────────────────────────────────────┐
│                   Visual Component Layer               │
│         (app/components/ - Market, UI, Portfolio)      │
└───────────────────────────┬────────────────────────────┘
                            │ Reads & triggers actions
                            ▼
┌────────────────────────────────────────────────────────┐
│                   Logical Hook Layer                   │
│         (app/hooks/ - useTrading, useEnableTrading)    │
└───────────────────────────┬────────────────────────────┘
                            │ Calls query / API services
                            ▼
┌────────────────────────────────────────────────────────┐
│                  Global State Managers                 │
│         (Zustand stores, Query Cache, Providers)       │
└───────────────────────────┬────────────────────────────┘
                            │ Synchronizes on-chain / API
                            ▼
┌────────────────────────────────────────────────────────┐
│              Services & Backend API Routes             │
│            (app/services/ & app/routes/api/)           │
└────────────────────────────────────────────────────────┘
```

1. **Provider Layer (`app/providers/`)**: Injects critical, global contexts (Web3 wallet states, React Query client caches, and CSS themes).
2. **Dynamic Server API proxies (`app/routes/api/`)**: Server-side proxies that solve CORS issues, generate cryptographically secure L2 HMAC-SHA256 headers, and route blockchain RPC queries through secure nodes.
3. **Logic Services (`app/services/` & `app/hooks/`)**: Wrappers for data fetching (`app/services/api/`), real-time socket connections (`clobMarketSocket`), order construction, and wallet setup state machines.
4. **Zustand State (`app/stores/`)**: Holds short-term states and wallet-linking records with schema migrations (v1 to v5).
5. **UI Component Layer (`app/components/`)**: Features atomic styling blocks and dynamic cards mapped directly to matching datasets.

---

## 3. Data Flow Diagrams

Here are the visual representations of key data flows across the system:

### A. Core Request Flow: Frontend → Service → API → CLOB
```
┌───────────────┐      useMarketsQuery()      ┌───────────────┐
│   Frontend    ├────────────────────────────>│  Api Service  │
│   Component   │<────────────────────────────┤ (markets.ts)  │
└───────────────┘       React Query Cache     └───────┬───────┘
                                                      │
                                                      │ xior HTTP Get
                                                      ▼
┌───────────────┐      polymarketFetch()      ┌───────────────┐
│  Polymarket   │<────────────────────────────┤  API Proxy    │
│   Gamma API   │────────────────────────────>│ (/api/markets)│
└───────────────┘      JSON Payload response  └───────────────┘
```

### B. Wallet Registration: Wallet → Proxy Wallet → Relayer
```
┌───────────────┐    1. checkProxyAddress()   ┌───────────────┐
│  Connected    ├────────────────────────────>│ Zustand Store │
│  Wallet (EOA) │<────────────────────────────┤ (useStore.ts) │
└───────┬───────┘    No proxy found: register └───────────────┘
        │
        │ 2. signTypedDataAsync()
        ▼
┌───────────────┐  3. executeDepositWalletBatch() ┌───────────┐
│   Deposit     ├────────────────────────────────>│ Relayer   │
│ Wallet Proxy  │<────────────────────────────────┤ Service   │
└───────────────┘    4. Wallet deployed on Polygon └───────────┘
```

### C. Live Updates: Market → Outcome → Trading Panel
```
┌────────────────────────────────────────────────────────┐
│                  clobMarketSocket                      │
│ (wss://ws-subscriptions-clob.polymarket.com/ws/market) │
└───────────────────────────┬────────────────────────────┘
                            │ 1. Establishes sub with asset IDs
                            ▼
┌────────────────────────────────────────────────────────┐
│             Price Throttler (FLUSH_THROTTLE)           │
│   - Round to nearest 4 decimals (quantize)             │
│   - Buffer up updates using requestAnimationFrame      │
│   - Flush changes to listeners every 350ms             │
└───────────────────────────┬────────────────────────────┘
                            │ 2. Emits midpoint price
                            ▼
┌───────────────────────┐   │   ┌────────────────────────┐
│  Continuous Header    │<──┴──>│  Trading Panel Slip    │
│  (Calculates Spread)  │       │ (Recalculates Buy/Sell)│
└───────────────────────┘       └────────────────────────┘
```

### D. Order Placement & On-Chain Settlement
```
┌───────────────┐      1. signTypedData()     ┌───────────────┐
│  User Wallet  ├────────────────────────────>│  useTrading   │
│  (EOA Signer) │<────────────────────────────┤ (signing.ts)  │
└───────────────┘      EIP-712 Signature hash └───────┬───────┘
                                                      │
                                                      │ 2. POST Order Payload
                                                      ▼
┌───────────────┐      4. Matches order       ┌───────────────┐
│  Polymarket   │<────────────────────────────┤   API Route   │
│   CLOB API    │────────────────────────────>│  (/api/trade) │
└───────┬───────┘    L2 HMAC Signed Headers   └───────────────┘
        │
        │ 5. Settles Trade On-Chain
        ▼
┌─────────────────────────────────────────────┐
│             Polygon Blockchain              │
│       - CTF Exchange v2 Contract            │
│       - Deducts pUSD / transfers shares     │
└─────────────────────────────────────────────┘
```

### E. Portfolio Sync Flow
```
┌───────────────┐    1. poll balance every 10s   ┌────────────┐
│  useWalletSync├──────────────────────────────>│ useBalance │
└───────┬───────┘                               └─────┬──────┘
        │                                             │
        │ 2. Syncs pUSD formatted amount              │ Fetches
        ▼                                             ▼
┌───────────────┐  3. fetch positions         ┌──────────────┐
│ Zustand Store │<────────────────────────────┤ /api/data/*  │
│ (State.USDC)  │                             │ (Positions)  │
└───────────────┘                             └──────────────┘
```

---

## 4. Key Design Principles

1. **Deterministic State Resolution**: Wallet changes trigger an immediate state machine sweep to recalculate approvals, proxy wallets, and balance indicators.
2. **CORS Safe Routing**: All communication with Polymarket APIs (`gamma-api`, `data-api`, `clob`) and Binance is routed through server-side handlers to shield secrets, inject headers, and resolve CORS blocks.
3. **Optimistic Updates**: Immediate visual rendering of positions during trades, syncing in the background as the on-chain settlement confirms, offering an instant feedback loop.
4. **Anti-Flicker WebSockets**: Heavy websocket throttling guarantees that high-frequency book changes are batched, preventing UI lag and layout shifts.
