# Hooks Documentation — `app/hooks/`

This directory contains reusable React hooks that manage Web3 connection synchronization, state machine onboarding, real-time prices, and cryptographic trade submissions.

---

## 1. Core Onboarding Hook: `useEnableTrading.ts`

- **Purpose**: Manages the step-by-step state machine wizard to link and fund a user's Polymarket-compatible proxy wallet.
- **Onboarding States (`TradingOnboardingStatus`)**:
  - `disconnected`: The user has not connected their browser EOA.
  - `checking`: Reading on-chain bytes and proxy registers.
  - `needs_registration`: No proxy wallet registry found for EOA. Prompts proxy deployment.
  - `needs_deposit`: Proxy wallet exists but holds `0` pUSD.
  - `needs_api_key`: Wallet has funds but is missing derived CLOB session keys.
  - `needs_approvals`: Missing CTF/pUSD ERC20 or ERC1155 spend approvals.
  - `ready`: All requirements satisfied; the user can trade gaslessly.
- **Key Methods**:
  - `checkProxyAddress()`: Resolves proxy address using `/api/clob/data/proxy` or `@polymarket/builder-relayer-client` derivation. Supports Gnosis Safes (`signatureType 2`) and ERC-7739 deposit contracts (`signatureType 3`).
  - `bridgeRegisterWallet()`: Deploys a new `signatureType 3` deposit wallet.
  - `deriveApiKeys()`: Formulates the EIP-712 `ClobAuth` message, prompts EOA signature, and registers credentials via `/auth/api-key`.
  - `approveTokens()`: Batches approvals (pUSD and outcome tokens) for CTF/NegRisk Exchange contracts. For proxy wallets, routes gasless batches through the custom relayer.

---

## 2. Core Trading Hook: `useTrading.ts`

- **Purpose**: Executes trade placement, order cancellation, open order heartbeats, and trade history fetching against the Polymarket CLOB.
- **Key Methods**:
  - `placeOrder(params)`:
    1. Triggers preflight balance and allowance checks on-chain (using `blockTag: 'latest'` to prevent cache lag).
    2. Invokes `/balance-allowance/update` before submission to refresh the CLOB cache.
    3. Triggers EIP-712 (or POLY_1271 / ERC-7739) order signing based on active `signatureType`.
    4. Posts serialized order structures to `/api/trade`.
  - `cancelOrder(orderId)`: Submits order deletions to the API route.
  - `startHeartbeat()` & `stopHeartbeat()`: Coordinates a 5-second interval heartbeat. This keeps resting limit orders (`GTC`) active on the CLOB backend.

---

## 3. Web3 & Balance Sync Hook: `use-wallet-sync.ts`

- **Purpose**: Synchronizes active browser wallet status and formatted token balances directly into the Zustand global store.
- **Key Logic**:
  - Sourced from `useAccount()` (Wagmi).
  - Determines the **Effective Wallet**: Reads balance for the proxy wallet when linked (since the proxy contract holds the user's trading funds), falling back to EOA.
  - Polls on-chain `pUSD` balances every 10 seconds to keep UI displays synchronized.
  - Prevents credentials leakage by wiping the cached store if the connected EOA address changes.

---

## 4. Real-Time Pricing: `use-real-time-prices.ts`

- **Purpose**: Coordinates real-time price feeds for a dynamic set of token IDs.
- **Key Logic**:
  - Subscribes to the single global `clobMarketSocket` interface.
  - Switches automatically to parallel HTTP polling (via `/api/live-price/:id` every 15 seconds) if websockets are blocked or experience connection drops.

---

## 5. Other Utility Hooks

- `use-bridge.ts`: Interfaces with bridge endpoints (`/api/bridge-deposit`, `/api/bridge-assets`, `/api/bridge-status`) to help users onboard.
- `use-claim-rewards.ts`: Manages reward withdrawals.
- `use-toast.ts`: Central toast dispatch wrapper.
