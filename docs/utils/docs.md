# Utilities Documentation — `app/utils/`

This directory provides atomic formatting utilities, directional solvers, cryptographic domain mappings, and validation checks.

---

## 1. Primary Utilities: `utils.ts`

- **Purpose**: A bundle of presentation and sync handlers.
- **Visual Formatting**:
  - `cn(...)`: Integrates `clsx` and `tailwind-merge` to handle dynamic style classes safely.
  - `formatNumber(num)`: Formats volume figures (e.g. `1.2M`, `500K`).
  - `formatET(date, pattern)`: Force formats timestamps into **Eastern Time (ET)** to match Polymarket's clock intervals (e.g. `"6:35 AM"`, `"Apr 17"`).
  - `formatCent(price, isRecurring)`: Formats odds values. For standard markets, shows one decimal if not an integer; for recurring markets, rounds to the nearest whole number.
- **Upstream Data Fetchers**:
  - `getPublicProfile(...)` -> Sourced profile parameters.
  - `getPositions(...)` & `getClosedPositions(...)` -> Active and closed trade tables.
  - `getUserTrades(...)` -> Resolves, normalizes, and sorts user transactions.
- **Local Cache Management**:
  - `saveLocalTrade(trade)`: Stores a copies of matched trades inside `localStorage` under `local_trades`.
  - `getLocalTrades()`: Recovers local trade logs to populate the history panel instantly.

---

## 2. Directional Mapping Solver: `market-utils.ts`

- **Purpose**: Solves a core UI problem: prediction markets often represent price windows (Up/Down) using standard YES/NO tokens under the hood.
- **Key Methods**:
  - `isRecurringMarket(market)`: Detects if an event is timeframe-bound (evaluates title matching, e.g. `Hourly`, `5 Minutes`, `4:05AM-4:10AM`, or `7AM ET`).
  - `getMarketDisplayTitle(market)`: Splits standard composite titles (e.g., `"Bitcoin - UP or DOWN - 5 Minutes"`) into clean titles (`"Bitcoin - 5 Minutes"`) and subtitles (`"UP"` / `"DOWN"`).
  - `getMarketOutcomeLabels(...)` & `getOutcomeDisplayLabel(...)`: Maps YES to **UP** and NO to **DOWN** visually in sidebar sheets and portfolio grids.

---

## 3. Cryptographic API Key Domain: `clobAuth.ts`

- **Purpose**: Defines standard metadata used when EOA wallets sign to authorize API sessions.
- **Domain Mapping**:
```typescript
export const CLOB_DOMAIN = {
    name: 'ClobAuthDomain',
    version: '1',
    chainId: 137,
} as const;
```

---

## 4. Asset Utility: `asset-utils.ts`

- **Purpose**: Handles on-chain pUSD conversions.

---

## 5. Validations Engine: `validations/market.ts`

- **Purpose**: Integrates **Zod** schema validations to sanitize external API payloads before loading them into Zustand stores or React Query caches.
