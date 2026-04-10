# API Routes Documentation

## app/routes/api
- **Description**: This folder acts as the **"Control Center"** for all data entering and leaving the application. It functions like a middleman that talks to big external databases (like Polymarket and Binance) and translates that complex information into a simple format the website can understand. It also handles "behind-the-scenes" tasks like security, regional restrictions (geo-blocking), and calculating massive trading statistics so the website stays fast and easy to use.
- **Subfolders**: `categories`, `live-price`, `markets`, `orderbook`, `price-history`
- **Files**:
  - **comments.ts**
    - **Purpose**: Fetches and caches user commentary for specific markets.
  - **rpc.ts**
    - **Purpose**: A server-side "bridge" (proxy) for blockchain network calls.
  - **stats.ts**
    - **Purpose**: Aggregates global platform health statistics.
    - **API Endpoints Used**:
      - `https://gamma-api.polymarket.com/events?active=true&closed=false&limit=500&order=volume&ascending=false`:
        - **Work**: Retrieves data to calculate 24h volume.
        - **Implementation Snippet**:
          ```typescript
          const headers = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };
          const res = await fetch('https://gamma-api.polymarket.com/events?active=true&closed=false&limit=500&order=volume&ascending=false', { headers });
          const events = await res.json();
          ```
      - `https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT`:
        - **Work**: Fetches current Bitcoin spot price.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT');
          const data = await res.json();
          const btcPrice = parseFloat(data.price);
          ```
