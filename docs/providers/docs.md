# Providers Documentation — `app/providers/`

This directory contains the foundational context providers that wrap the entire application layout in `root.tsx`. They bootstrap the app's connection to the blockchain and set up data caches.

---

## 1. `query-provider.tsx`

- **Purpose**: Implements the **TanStack Query (React Query)** data-caching layer. It keeps information retrieved from APIs active and fresh, eliminating repetitive network requests.
- **Key Responsibilities**:
  - Automatically fetches and updates outdated API records in the background.
  - Controls cache lifetime and synchronization across focus triggers.
- **Implementation & Defaults**:
  - `staleTime`: Configured to `30,000` milliseconds (30 seconds) to ensure that market grids and price statistics are refreshed regularly.
  - `refetchOnWindowFocus`: Set to `true` to ensure that when a user switches tabs and returns, the dashboard instantly syncs with current market prices.
- **Dependencies**: `@tanstack/react-query`, `@tanstack/react-query-devtools`.

---

## 2. `web3-provider.tsx`

- **Purpose**: The **Web3 Connection Manager**. Integrates **RainbowKit**, **Wagmi**, and **Viem** to securely link external user wallets (MetaMask, Rabby, Coinbase Wallet) with the platform.
- **Key Responsibilities**:
  - Manages Ethereum / Polygon client interfaces.
  - Implements a secure **RPC Proxy Transport** pattern to bypass regional restrictions, solve CORS blocks, and prevent API key exposure.
- **RPC Proxy Routing**:
  - Standard blockchain requests are not sent directly to public infura/alchemy nodes from the browser.
  - Instead, the transport routes request payloads through the server-side proxy endpoint `/api/rpc?chainId={id}`.
- **Supported Chains**:
  - Primary network: **Polygon Mainnet** (where CTF settlement contract execution occurs).
  - Secondary/Fallback: **Ethereum Mainnet**, **Arbitrum**, **Base**.

### Web3 Configuration Snippet
```typescript
function proxyTransport(chainId: number) {
    // Routes web3 requests through the secure proxy route
    return http(`/api/rpc?chainId=${chainId}`);
}

export const config = getDefaultConfig({
    appName: 'Polymarket Web Client',
    projectId: import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || 'mock-id',
    chains: [polygon, mainnet],
    transports: {
        [polygon.id]: proxyTransport(polygon.id),
        [mainnet.id]: proxyTransport(mainnet.id),
    },
    ssr: true,
});
```

- **Dependencies**: `@rainbow-me/rainbowkit`, `wagmi`, `viem`.
