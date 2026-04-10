# Providers Documentation

## app/providers
- **Description**: This directory contains "Providers"—the foundation layers of the application. They wrap the entire website to provide global features like database connections (Query), blockchain security (Web3), and themes.
- **Subfolders**: None
- **Files**:
  - **query-provider.tsx**
    - **Purpose**: A data-caching layer that keeps information from the server around so the website feels faster.
    - **Key Logic**: 
        1. Configures the website to remember data for 60 seconds (`staleTime`).
        2. Prevents the website from "flickering" or reloading data too often when you switch browser tabs.
    - **APIs Used**: **TanStack Query (QueryClient)**

  - **web3-provider.tsx**
    - **Purpose**: The "Identity" layer that connects your crypto wallet (like MetaMask or Rabby) to the platform.
    - **Key Logic**: 
        1. **Chains**: Configures the networks we support (Polygon, Ethereum, Base).
        2. **RPC Proxy**: Instead of the browser talking directly to the blockchain (which often gets blocked), it uses our server as a "middleman" (proxy).
    - **Code Snippet**:
      ```typescript
      // Configuring custom RPC proxy transport for each chain
      function proxyTransport(chainId: number) {
          // All blockchain traffic goes to /api/rpc first
          return http(`/api/rpc?chainId=${chainId}`);
      }

      const config = getDefaultConfig({
          appName: 'SURGE',
          chains: [polygon, mainnet, base, arbitrum],
          transports: {
              [polygon.id]:  proxyTransport(polygon.id),
              [mainnet.id]:  proxyTransport(mainnet.id),
          },
      });
      ```
    - **APIs Used**: **Wagmi**, **RainbowKit**, **Viem (http)**
    - **API Endpoints Used**:
      - `/api/rpc?chainId={chainId}`: A secure server-side bridge that handles all blockchain communication to prevent regional blocking and CORS errors.
