# Services Layer Documentation — `app/services/`

This directory implements the core communication logic of the application. It contains the HTTP clients, live WebSocket managers, and low-level cryptographic signing primitives.

---

## 1. Network Clients: `services/api/client.ts`

- **Purpose**: Instantiates the central HTTP client using **xior**.
- **Configuration**:
  - Configures `baseURL` as `/api` (or environment-sourced dynamic path).
  - Establishes a `timeout` limit of `30,000` milliseconds.
  - Registers a global **Response Interceptor** that logs `429 Rate Limit` issues to developer consoles for troubleshooting.

---

## 2. Market Data Sourcing: `services/api/markets.ts`

- **Purpose**: Defines fetchers that pull metadata from server proxies:
  - `getMarkets(params)`: Requests list details (category, timeframe, search filters).
  - `getMarket(id)`: Queries detailed parameters for a single market.
  - `getMarketHolders(...)` & `getMarketPositions(...)`: Fetches whaling stats and holding positions.
  - `getMarketActivity(...)`: Returns historical trade events for the charts.
  - `getComments(...)`: Sourced comments.
  - `getRelatedMarkets(...)`: Sourced related events.

---

## 3. Financial Price Solvers: `services/api/prices.ts`

- **Purpose**: Aggregates spot pricing fallbacks and historical intervals.
- **Key Methods**:
  - `fetchCryptoPrice(symbol, start, variant)`: Queries the local proxy route `/api/crypto/price` (merging oracle windows with live prices).
  - `fetchCryptoPriceHistory(...)`: Gathers Oracle history.
  - `fetchOHLCData(symbol, interval, limit, start, end)`: Pulls Binance candlestick data (`/api/binance/klines`) and normalizes it to a unified interface (`OHLCPoint`).

---

## 4. Real-Time Price Socket Manager: `services/realtime/clob-market-socket.ts`

- **Purpose**: Manages a high-performance **WebSocket Subscription System** linked to Polymarket CLOB.
- **WebSocket Endpoint**: `wss://ws-subscriptions-clob.polymarket.com/ws/market`
- **Architectural Innovations**:
  1. **Anti-Flicker Micro-Animations Throttling**:
     Rather than re-rendering components on every single packet (which could be hundreds of updates/second), the socket manager uses `requestAnimationFrame` + `setTimeout` to batch pricing updates inside a throttle window of **350ms** (`FLUSH_THROTTLE_MS`).
  2. **Price De-Noising (Quantization)**:
     CLOB spreads shift by fractional cents. To eliminate sub-tick midpoint jitter without losing visual precision, prices are rounded using `PRICE_QUANTUM = 10,000` (4 decimals).
  3. **Spread Vacuum Freezing**:
     If best Ask and best Bid spreads diverge by more than **20 cents** (indicating a temporary drop in market liquidity), the system freezes the UI on the last known valid price, preventing layout jumps.
  4. **Parallel HTTP Polling Fallback**:
     If connection errors drop the WebSocket state, the manager runs a 15-second parallel polling interval querying `/api/live-price/...` to ensure uninterrupted updates.

---

## 5. Cryptographic Signatures Engine: `services/trading/signing.ts`

- **Purpose**: The core cryptographic module for order formatting, EIP-712 typing, ERC-7739 POLY_1271 packaging, and L2 HMAC authentication header creation.
- **Key Methods**:
  - `buildPoly1271Signature(innerSig, exchange, order)`: Assembles the final 1271 wrapper array using `appDomainSep` and `contentsHash` to satisfy ERC-7739 specifications.
  - `buildPoly1271AuthSignature(...)`: Builds authentication signatures for proxy wallet derivation.
  - `buildL2Headers(key, secret, passphrase, timestamp, method, path, body)`: Computes base64 HMAC-SHA256 signatures, resolving URL-safe base64 mappings.
  - `computeBuyAmounts(...)` & `computeSellAmounts(...)`: Rounds shares and dollar budgets to fit Polymarket's order book limits (`ROUNDING_CONFIG` mapping sizes to ticks `0.1` through `0.0001`).
