# Live Price API Documentation

## app/routes/api/live-price
- **Description**: This folder is the **"Price Guard."** Its job is to make sure users always see an accurate price, even if the primary data source is slow or broken. It uses a triple-check system to verify prices from multiple different "angles" so that no one is ever trading based on outdated or incorrect numbers.
- **Subfolders**: None
- **Files**:
  - **$tokenId.tsx**
    - **Purpose**: Provides a robust fallback for real-time asset pricing.
    - **Key Logic**: Parallel price resolution using Midpoint -> Last Trade -> Order Book depth.
    - **APIs Used**: **CLOB API**, **fetch**, **Promise.all**
    - **API Endpoints Used**:
      - `https://clob.polymarket.com/midpoint?token_id={id}`:
        - **Work**: Primary price consensus engine.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch(`${CLOB_API_URL}/midpoint?token_id=${id}`, { headers });
          if (res.ok) {
              const data = await res.json();
              if (data.mid) price = Number(data.mid);
          }
          ```
      - `https://clob.polymarket.com/last-trade-price?token_id={id}`:
        - **Work**: Transaction history lookup fallback.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch(`${CLOB_API_URL}/last-trade-price?token_id=${id}`, { headers });
          if (res.ok) {
              const data = await res.json();
              if (data.price) price = Number(data.price);
          }
          ```
