# Markets API Documentation

## app/routes/api/markets
- **Description**: This folder is the **"Market Discovery Engine."** It is responsible for finding, filtering, and preparing every single prediction market you see on the homepage. It acts as a **Data Translator** that takes messy raw information from the Polymarket network and cleans it up—fixing display names, calculating real-time prices, and matching outcomes—so that everything is accurate and easy for the user to understand.
- **Subfolders**: None
- **Files**:
  - **loader.ts**
    - **Purpose**: Power the market discovery grid.
    - **API Endpoints Used**:
      - `https://gamma-api.polymarket.com/events`:
        - **Work**: Standard event discovery.
        - **Implementation Snippet**:
          ```typescript
          const gammaUrl = new URL('https://gamma-api.polymarket.com/events');
          gammaUrl.searchParams.set('limit', limit);
          gammaUrl.searchParams.set('offset', offset);
          
          const response = await fetch(gammaUrl.toString(), {
              headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
          });
          const events = await response.json();
          ```
  - **$id.tsx**
    - **Purpose**: Resolve full details for a specific market or event.
    - **API Endpoints Used**:
      - `https://gamma-api.polymarket.com/events/{id}`:
        - **Work**: Individual event detail retrieval.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch(`https://gamma-api.polymarket.com/events/${id}`, {
              headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
          });
          const event = await res.json();
          ```
