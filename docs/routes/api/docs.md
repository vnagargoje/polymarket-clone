# API Routes Documentation — `app/routes/api/`

This directory acts as the **Server-Side API Gateway** of the application. Since Polymarket's direct API surfaces (Gamma, Data, and CLOB) do not expose permissive CORS headers to client browsers, and require cryptographic authorization headers, all frontend requests are routed through these local API endpoints.

---

## 1. Core Endpoints & Specifications

### A. Core Trading Controller: `/api/trade`
- **Source File**: `app/routes/api/trade/route.ts`
- **Method**: `POST`
- **Security**: Derives cryptographic **L2 HMAC-SHA256 Auth Headers** on the server using base64 L2 secrets.
- **Request Format (Generic)**:
```json
{
  "action": "post-order" | "cancel-order" | "cancel-all" | "get-open-orders" | "get-trades" | "heartbeat" | "update-balance-allowance" | "get-fee-rate" | "get-market-info",
  "apiKeys": { "apiKey": "UUID", "secret": "b64", "passphrase": "string" },
  "address": "0xOwnerAddress",
  ...actionSpecificPayloads
}
```

#### Action Endpoints Detailed:
1. **`post-order`**: Submits a signed order to the CLOB.
   - **Payload**: `{ signedOrder: { order, signature, owner, orderType } }`
   - **Error Handling**: For hosted Gnosis Safes (`sigType 2`) or deposit contracts (`sigType 3`), if the CLOB returns a balance/allowance error, the API route automatically attempts a `/balance-allowance/update` sweep and retries order submission.
2. **`cancel-order`**: Cancels a specific open order.
   - **Payload**: `{ orderId: "0x..." }`
3. **`heartbeat`**: Extends resting limit orders (`GTC`).
   - **Payload**: `{ heartbeatId: "string" }`
   - **Response**: `{ heartbeat_id: "new_string" }`
4. **`update-balance-allowance`**: Forces the CLOB indexer to re-inspect on-chain ERC20 balances.
   - **Payload**: `{ sigType: 2 | 3, assetType: "COLLATERAL" | "CONDITIONAL", tokenId?: "string" }`

---

### B. Wallet Address Resolver: `/api/trading-wallet`
- **Source File**: `app/routes/api/trading-wallet.ts`
- **Method**: `GET`
- **Parameters**: `?address=0xOwnerAddress`
- **Purpose**: Maps a user's connected EOA to their registered Polymarket proxy contract.
- **Upstream Sourced**: `GET https://clob.polymarket.com/data/proxy?address={address}`
- **Response Shape**:
```json
{
  "success": true,
  "ownerAddress": "0xOwnerAddress",
  "walletAddress": "0xProxyAddress",
  "proxyAddress": "0xProxyAddress"
}
```

---

### C. Live Pricing Parallel Sourced: `/api/live-price/:tokenId`
- **Source File**: `app/routes/api/live-price/$tokenId.tsx`
- **Method**: `GET`
- **Parameters**: Dynamic splat/split list of token IDs, e.g. `/api/live-price/12345,67890`
- **Purpose**: Fast parallel HTTP pricing resolver (acts as a backup when WebSockets are geographically blocked or disconnected).
- **Execution & Retry Flow**:
  For each requested token ID, the resolver queries up to three fallbacks (with 2 retries and 500ms jitter):
  1. **CLOB Midpoint**: `GET /midpoint?token_id={id}`
  2. **Last Trade Price**: `GET /last-trade-price?token_id={id}` (if midpoint fails or returns 0)
  3. **Orderbook**: `GET /book?token_id={id}` (extracts best Ask/Bid if trades fail)
- **Response Shape**:
```json
{
  "12345": 0.52,
  "67890": 0.48
}
```

---

### D. User Trade History Sourced: `/api/trades`
- **Source File**: `app/routes/api/trades.ts`
- **Method**: `GET`
- **Parameters**: `?user=0xAddress&limit=100`
- **Upstream Sourced**: `GET https://data-api.polymarket.com/trades?user={user}`
- **Security**: Strips upstream CORS and returns formatted, sorted arrays (`sortBy=TIMESTAMP`, `sortDirection=DESC`).

---

## 2. Dynamic Wildcard Proxy Nodes

To streamline route configurations, three wildcard proxies capture dynamic sub-paths:

### A. Data Wildcard Node: `/api/data/*`
- **Source File**: `app/routes/api/data/$.ts`
- **Method**: `GET` / `POST`
- **Purpose**: Maps dynamic routes directly to `https://data-api.polymarket.com/`.
- **Primary Uses**:
  - `/api/data/positions?user={address}` -> Active holdings list.
  - `/api/data/closed-positions?user={address}` -> Historic settled positions.
  - `/api/data/public-profile?address={address}` -> User profiles.

### B. CLOB Wildcard Node: `/api/clob/*`
- **Source File**: `app/routes/api/clob/$.ts`
- **Purpose**: Maps requests directly to the CLOB host `https://clob.polymarket.com/`.
- **Primary Uses**:
  - `/api/clob/data/proxy?address={address}` -> Retrieves Safe proxy addresses.

### C. Relayer Wildcard Node: `/api/relayer/*`
- **Source File**: `app/routes/api/relayer/$.ts`
- **Purpose**: Proxies requests to the custom gasless transaction relayer.
- **Primary Uses**:
  - Deploying Safe proxies and submitting token approval transaction batches.

### D. Binance Wildcard Node: `/api/binance/*`
- **Source File**: `app/routes/api/binance/$.ts`
- **Purpose**: Proxies request payloads to `https://api.binance.com/api/v3/`.
- **Primary Uses**:
  - `/api/binance/klines?symbol=BTCUSDT&interval=1h` -> Historical candlestick charting.
  - `/api/binance/ticker/price?symbol=BTCUSDT` -> Live spot price fallback.
