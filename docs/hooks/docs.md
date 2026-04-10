# Hooks Documentation

## app/hooks
- **Description**: This directory contains specialized "Hooks" (custom React functions) that handle real-time data flow, user authentication, and system notifications. They keep the user interface synchronized with the blockchain and backend APIs.
- **Subfolders**: [queries](file:///c:/Projects/polymarket/polymarket-web/docs/hooks/queries/docs.md)
- **Files**:
  - **useEnableTrading.ts**
    - **Purpose**: A "Security & Permissions" engine that prepares a user's wallet for trading on Polymarket.
    - **Key Logic**: 
        1. **Proxy Wallet**: Checks if the user has a special trading address (proxy) and creates one if missing.
        2. **API Keys**: Generates secure session keys so the user doesn't have to sign every single trade individually.
        3. **Token Approval**: Grants permission for the app to move a specific amount of USDC for trades.
    - **Code Snippet**:
      ```typescript
      // EIP-712 Signing for API Key Generation
      const signature = await signTypedDataAsync({
          domain: CLOB_DOMAIN,
          types: CLOB_TYPES,
          primaryType: 'ClobAuth',
          message: {
              address: address,
              timestamp: Math.floor(Date.now() / 1000).toString(),
              nonce: BigInt(Math.floor(Math.random() * 1000000)),
              message: 'This message attests that I control the given wallet',
          },
      });
      ```
    - **APIs Used**: **Wagmi (signTypedData)**, **Viem**, **Axios**

  - **use-real-time-prices.ts**
    - **Purpose**: Monitors financial price movements live, ensuring charts and buttons show the latest value.
    - **Key Logic**: 
        1. **WebSocket**: Connects to the Polymarket price stream for millisecond-fast updates.
        2. **Auto-Reconnect**: If the internet drops, it automatically tries to reconnect every 3 seconds.
        3. **Backup Polling**: If WebSockets are blocked in the user's region, it switches to a slower "polling" method (fetching every 15 seconds) as a safety net.
    - **Code Snippet**:
      ```typescript
      // Initializing WebSocket with auto-reconnect fallback
      const connect = useCallback(() => {
          const ws = new WebSocket(CLOB_WS_URL);
          ws.onmessage = (event) => {
              const data = JSON.parse(event.data);
              // Update state with the new price received from the stream
              if (data.asset_id && data.price) {
                  setPrices(prev => ({ ...prev, [data.asset_id]: parseFloat(data.price) }));
              }
          };
          ws.onclose = () => setTimeout(connect, 3000); // Wait 3s then reconnect
      }, [tokenIds]);
      ```
    - **APIs Used**: **WebSocket Browser API**, **React.useCallback**, **React.useEffect**

  - **use-toast.ts**
    - **Purpose**: Manages pop-up alerts (Toasts) to tell users if an action succeeded or failed.
    - **Key Logic**: Maintains a global queue of messages and automatically hides them after a few seconds.
    - **APIs Used**: **React.useState**, **React.useReducer**
