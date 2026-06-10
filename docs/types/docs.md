# Types Schema Documentation — `app/types/`

This directory provides the strongly typed TypeScript interfaces and types that drive the entire platform, ensuring data safety across server payloads, websocket ticks, and state-machine transitions.

---

## 1. Core Data Models

### A. Market Interface (`Market`)
Represents a prediction market event:
- `id` (string): Unique identifier.
- `title` & `description` (string): Core metadata.
- `outcomes` (`Outcome[]`): The available trading options (Yes/No or candidate arrays).
- `clobTokenIds` (`string[]`): Outcomes mapped directly to ERC-1155 assets on-chain.
- `isRecurring` (boolean): Flag identifying hourly/daily crypto price window slots.
- `negRisk` (boolean): Flag identifying multi-outcome categorical risk event structures.

### B. Outcome Interface (`Outcome`)
Represents an individual tradeable option within a market:
- `price` (number): The trading probability (0 to 1).
- `clobTokenId` (string): CLOB token ID used for live BUY price fetching.
- `clobTokenIdNo` (string): CLOB token ID used for live NO price fetching.
- `noPrice` (number): Volatile market price for the NO outcome side.

---

## 2. Onboarding & State Machine Types

These types drive the `useEnableTrading` status updates:
- **`TradingOnboardingStatus`**:
  - Defines the visual modal views: `'disconnected' | 'checking' | 'needs_registration' | 'waiting_for_proxy' | 'needs_deposit' | 'needs_api_key' | 'needs_approvals' | 'ready' | 'trading' | 'error'`.
- **`TradingNextAction`**:
  - The deterministic steps in the wizard: `'connect_wallet' | 'check_status' | 'register_wallet' | 'wait_proxy' | 'deposit_funds' | 'enable_api' | 'approve_tokens' | 'none'`.
- **`TradingAccountClass`**:
  - Classification for returning wallets: `'unknown' | 'fresh_wallet' | 'returning_app_wallet' | 'existing_polymarket_wallet'`.

---

## 3. Bridge Sourcing Interfaces

Defines steps to bridge funds from other chains (EVM, SVM) to Polygon `pUSD`:
- **`BridgeFlowStep`**:
  - Tracks onboarding transitions: `'selection' | 'preparing' | 'sign' | 'bridging' | 'converting' | 'completed' | 'deposit' | 'failed'`.
- **`BridgeStatusResponse`**:
  - Maps incoming deposit parameters.
