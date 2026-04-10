# API Services Documentation

## app/services/api
- **Description**: This folder is the **"Communication Radio"** of the application. While our backend routes handle the data, these files are the tools the website uses to actually "talk" to those routes. It provides a clean, standardized way for the app to ask for information (like "get me the latest markets") without the user interface having to worry about complex network settings.
- **Subfolders**: None
- **Files**:
  - **client.ts**
    - **Purpose**: The core **"Operator"** that manages all network transmissions.
    - **Key Logic**: 
        1. Sets up the base URL for the API (defaulting to `/api`).
        2. Configures a "Timeout" so the app doesn't wait forever on a slow connection.
        3. Adds an **Interceptor**: If the app hits a rate limit (Error 429), it automatically logs a warning to tell developers to slow down.
    - **Code Snippet**:
      ```typescript
      // Configuring the global network client
      const api = xior.create({
          baseURL: '/api',
          timeout: 30000, // 30 seconds
      });

      // Handling rate limits automatically
      api.interceptors.response.use(
          (res) => res,
          (err) => {
              if (err.response?.status === 429) console.error('Rate limit exceeded');
              return Promise.reject(err);
          }
      );
      ```
    - **APIs Used**: **xior** (a lightweight network library)

  - **markets.ts**
    - **Purpose**: A collection of tools for fetching and organizing market data.
    - **Key Logic**: 
        1. Uses the `client` (Operator) to send specific requests for categories, list of markets, or details of a single market.
        2. Simplifies complex parameters (like search terms or limits) into a format the server understands.
    - **APIs Used**: **client.ts** (Internal), **Market (Type)**
    - **API Endpoints Targeted**:
      - `/markets`: Fetches the list of markets with filters.
      - `/categories`: Fetches the dynamic navigation labels.

  - **prices.ts**
    - **Purpose**: The **"Price Messenger"** that fetches financial data directly from external sources.
    - **Key Logic**: 
        1. Connects directly to **Binance** (a world-leading crypto exchange).
        2. Formats "Klines" (Candlestick data) so it can be drawn on high-fidelity financial charts.
    - **Code Snippet**:
      ```typescript
      // Fetching and transforming Binance data for charts
      export async function fetchOHLCData(symbol, interval = '1h') {
          const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}`;
          const response = await fetch(url);
          const data = await response.json();
          
          // Clean up the data for our chart library
          return data.map(item => ({
              time: Math.floor(item[0] / 1000), // Time
              open: parseFloat(item[1]),         // Start Price
              close: parseFloat(item[4]),        // End Price
          }));
      }
      ```
    - **APIs Used**: **Binance Public API**, **Fetch**
    - **API Endpoints Used**:
      - `https://api.binance.com/api/v3/ticker/price`: Latest spot price.
      - `https://api.binance.com/api/v3/klines`: Historical movement data.
