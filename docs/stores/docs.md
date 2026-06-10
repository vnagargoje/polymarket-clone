# State Stores Documentation — `app/stores/`

This directory manages global client state using **Zustand**. It stores short-term filters, recent search queries, active Web3 wallet synchronization details, and Polymarket CLOB V2 session credentials.

---

## 1. `useStore.ts`

- **Purpose**: The central global warehouse and state machine of the application. It acts as the single source of truth for UI configurations, active wallet states, and CLOB credentials.
- **Key Features**:
  - **State Persistence**: Uses Zustand's `persist` middleware to automatically back up critical trading details and search records inside `localStorage` under the key `'polymarket-trading-storage'`.
  - **Selective Storage (Partialization)**: Only critical session parameters (like terms validation, derived API keys, and search history) are written to local storage. Temporary state (like connected EOA address or volatile UI states) is excluded to prevent leakage.
  - **Versioned Migrations**: Currently runs **Store Version 5**. Older stores automatically migrate schemas on load to resolve major V2 contract additions, signature updates, and state-machine transitions without breaking user sessions.

---

## 2. Store State Schema

### A. Filter State (`filter`)
Manages active discovery filter arguments for the home market grids:
```typescript
filter: {
    category: string | null;     // E.g. 'Crypto', 'Politics'
    search: string;              // Search input string
    sortBy: 'volume' | 'endDate' | 'liquidity' | null;
    timeFilter: string | null;   // E.g. '5m', '1h', '1d'
    assetFilter: string | null;  // E.g. 'BTC', 'ETH'
    topFilter: string | null;    // E.g. 'up-down', 'hit-price'
}
```

### B. Trading Core State (`trading`)
Implements the onboarding state machine, caching live balances and contract credentials:
```typescript
trading: {
    ownerAddress: string | null;        // Connected EOA (API key owner)
    depositWalletAddress: string | null;// ERC-7739 deposit contract wallet (sigType 3)
    proxyAddress: string | null;        // Proxy contract address (funder)
    signatureType: 0 | 2 | 3;           // 0=EOA, 2=Gnosis Safe, 3=Deposit Contract
    isWalletReady: boolean;
    isApprovalsReady: boolean;
    isProxyDeployed: boolean;
    isApiEnabled: boolean;
    isTokensApproved: boolean;
    apiKeys: { apiKey; secret; passphrase } | null;
    isTermsAccepted: boolean;
    balance: number;                    // Live pUSD balance in dollars
    onboardingStatus: TradingOnboardingStatus; // 'disconnected' | 'checking' | 'ready' | etc.
    nextRequiredAction: TradingNextAction;     // 'connect_wallet' | 'enable_api' | etc.
    accountClass: TradingAccountClass;         // 'fresh_wallet' | 'returning_app_wallet' | etc.
}
```

### C. Optimistic Positions (`optimisticPositions`)
Bypasses on-chain block mining delays to offer **instant UI responsiveness** when buying or selling outcome tokens:
* When a user successfully places a market order, the store immediately injects an optimistic entry into `optimisticPositions`.
* This entry aggregates average cost basis and shares.
* **Auto-Clear**: Once the query cache refreshes and returns the on-chain positions from the indexer, the optimistic entry is cleared using `clearOptimisticPositions(marketId)`.

---

## 3. Store Actions

- `setWalletAddress(address)`: Updates the synchronized EOA. Wipes credentials if the EOA changes to prevent leakage.
- `setTradingState(key, value)`: Updates specific fields within the `trading` sub-state.
- `applyOptimisticTrade(trade)`: Computes and merges trades optimistically into the active positions grid.
- `resetTradingState()`: Cleanly wipes all keys and secrets when a user logs out.

---

## 4. Persisted Middleware & Migration History

* **Version 2**: Deprecated USDC.e approvals; cleared approval flags to force users to approve pUSD on the V2 CTF Exchange.
* **Version 4**: Forced the signature type to `2` (Gnosis Safe proxy) and cleared legacy API keys to resolve a V2 matching contract upgrade.
* **Version 5**: Injected onboarding status properties (`onboardingStatus`, `nextRequiredAction`, `accountClass`) to drive the step-by-step Enable Trading modal wizard.
