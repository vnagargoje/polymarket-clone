# Next Steps — Polymarket Trading App

## Status: Trading Core Implementation Complete ✅

The core trading flow is wired end-to-end: wallet connect → enable trading (proxy deploy, API keys, token approvals) → EIP-712 order signing → server-side CLOB proxy → order placement.

---

## Priority 1 — Verification & Stability

### 1.1 End-to-End Wallet Testing
- [ ] Test full flow with MetaMask on Polygon mainnet
- [ ] Verify EIP-712 signing prompt appears correctly
- [ ] Verify API credential derivation (L1 auth → create API key → store in Zustand)
- [ ] Verify token approvals target the correct Exchange contracts
- [ ] Place a real limit order on a low-liquidity market and confirm it appears on Polymarket
- [ ] Cancel the order and verify cancellation

### 1.2 Error Handling Hardening
- [ ] Handle wallet disconnection mid-trade gracefully
- [ ] Handle CLOB API errors (rate limits, insufficient balance, invalid signature)
- [ ] Add user-facing error toasts for all failure paths in `use-trading.ts`
- [ ] Handle expired API credentials (re-derive flow)

---

## Priority 2 — Missing UI

### 2.1 Open Orders Panel
- **Hook ready**: `useTrading().fetchOpenOrders` / `openOrders` exposed but no UI
- [ ] Build an "Open Orders" tab or section on the market detail page
- [ ] Show order side (Buy/Sell), outcome, price, size, filled amount, status
- [ ] Add cancel button per order (calls `cancelOrder`)
- [ ] Add "Cancel All" button
- [ ] Auto-refresh open orders on interval or after trade actions

### 2.2 Trade History
- **Hook ready**: `useTrading().fetchTrades` exposed but no UI
- [ ] Build a "Trade History" tab on the market detail page
- [ ] Show timestamp, side, outcome, price, size, fee
- [ ] Pagination support (CLOB API supports cursor-based pagination)

### 2.3 Portfolio / Positions Page
- [ ] New route: `/portfolio`
- [ ] Aggregate positions across all markets
- [ ] Show current value, P&L, avg entry price
- [ ] Link to market detail for each position

---

## Priority 3 — Trading UX Improvements

### 3.1 Better Price Discovery
- Current: Market orders use aggressive slippage (0.99 buy / 0.01 sell)
- [ ] Fetch orderbook best bid/ask before placing market orders
- [ ] Show estimated fill price and slippage to user
- [ ] Add price impact warning for large orders

### 3.2 Order Types
- Current: Only GTC (Good Till Cancel) supported
- [ ] Add GTD (Good Till Date) with date picker
- [ ] Add FOK (Fill or Kill) for market-like orders
- [ ] Add FAK (Fill and Kill / IOC) option

### 3.3 Balance Display
- [ ] Fetch and display USDC.e balance on Polygon
- [ ] Show conditional token balances for current market
- [ ] Warn when order size exceeds available balance

### 3.4 Heartbeat Indicator
- Heartbeat auto-starts when resting orders exist (every 5s)
- [ ] Add subtle UI indicator showing heartbeat is active
- [ ] Handle heartbeat failure (re-auth or notify user)

---

## Priority 4 — Infrastructure & Cleanup

### 4.1 Dependency Cleanup
- [ ] Remove `@polymarket/clob-client` from `package.json` — not used (we implemented signing directly via wagmi + server-side HMAC)
- [ ] Audit unused dependencies

### 4.2 WebSocket Live Prices
- Current: `use-real-time-prices.ts` has WebSocket + polling fallback
- [ ] Verify WebSocket connectivity through `/etc/hosts` DNS fix
- [ ] If WS works, ensure polling fallback only kicks in on WS failure

### 4.3 Environment Configuration
- [ ] Move CLOB API base URL to env variable
- [ ] Move contract addresses to a shared config file
- [ ] Add `.env.example` with required variables

### 4.4 DNS Workaround Documentation
- India DNS block affects all `*.polymarket.com` domains
- Current fix: `/etc/hosts` entries (see below)
- [ ] Document setup steps for new developers
- [ ] Consider a project-level proxy or VPN recommendation

**Current `/etc/hosts` entries:**
```
172.64.153.51   gamma-api.polymarket.com
104.18.34.205   clob.polymarket.com
104.18.34.205   ws-subscriptions-clob.polymarket.com
64.239.109.1    polymarket.com
66.33.60.67     docs.polymarket.com
```

---

## Priority 5 — Future Features

### 5.1 Notifications
- [ ] Toast/push notification when an order fills
- [ ] Price alert system for watched markets

### 5.2 Advanced Analytics
- [ ] Market depth chart (from orderbook data)
- [ ] Historical price charts with technical indicators
- [ ] Volume analysis

### 5.3 Multi-Market Trading
- [ ] Batch order placement across related markets
- [ ] Arbitrage detection between correlated outcomes

---

## Architecture Reference

```
Client (Browser)                          Server (React Router SSR)
┌─────────────────────┐                  ┌──────────────────────────┐
│ wagmi signTypedData  │──EIP-712 sig──▶ │ /api/trade (route.ts)    │
│ use-trading.ts       │◀──result──────  │   └─ HMAC L2 headers     │
│ useEnableTrading.ts  │                 │   └─ clob.polymarket.com │
│ useStore (Zustand)   │                 │                          │
│                      │                 │ /api/markets (loader.ts) │
│ Market Detail Page   │◀──market data── │   └─ gamma-api proxy     │
│ Trade Panel UI       │                 │                          │
└─────────────────────┘                  └──────────────────────────┘
```

**Key files:**
| File | Purpose |
|------|---------|
| `app/services/trading/signing.ts` | EIP-712 types, salt generation, order amount math |
| `app/hooks/use-trading.ts` | Main trading hook (place, cancel, heartbeat) |
| `app/hooks/useEnableTrading.ts` | 3-step setup (proxy, API keys, approvals) |
| `app/routes/api/trade/route.ts` | Server proxy for CLOB (L2 HMAC auth) |
| `app/stores/useStore.ts` | Persisted trading state (Zustand) |
| `app/utils/clobAuth.ts` | Auth domain/types constants |
| `app/routes/market/$id.tsx` | Market detail + trade panel UI |
