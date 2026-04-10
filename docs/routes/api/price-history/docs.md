# Price History API Documentation

## app/routes/api/price-history
- **Description**: This folder is the **"Time Machine."** It pulls the historical records for any market to show how the prices have webbed and flowed over the past hour, day, week, or even months. This data is what fuels the interactive charts, allowing users to see the history of a prediction before they decide to join in.
- **Subfolders**: None
- **Files**:
  - **$tokenId.tsx**
    - **Purpose**: Retrieves time-series probability history for a specific market token.
    - **API Endpoints Used**:
      - `https://clob.polymarket.com/prices-history`:
        - **Work**: Time-series database for prediction market prices.
        - **Implementation Snippet**:
          ```typescript
          const apiUrl = new URL('https://clob.polymarket.com/prices-history');
          apiUrl.searchParams.set('market', tokenId);
          apiUrl.searchParams.set('interval', interval);
          apiUrl.searchParams.set('fidelity', fidelityCount);
          
          const response = await fetch(apiUrl.toString(), {
              headers: { 'Accept': 'application/json', 'Origin': 'https://polymarket.com' }
          });
          const data = await response.json();
          ```
