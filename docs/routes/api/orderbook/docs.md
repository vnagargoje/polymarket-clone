# Orderbook API Documentation

## app/routes/api/orderbook
- **Description**: This folder is the **"Liquidity Radar."** It looks deep into the market to see exactly how many people are waiting to buy and sell at every possible price. It’s essential for showing users the "Market Depth," helping them understand if there is enough money in the market to support their trade without slippage.
- **Subfolders**: None
- **Files**:
  - **$tokenId.tsx**
    - **Purpose**: Fetches the pyramid of bids and asks for a market.
    - **API Endpoints Used**:
      - `https://clob.polymarket.com/book?token_id={id}`:
        - **Work**: Standard blockchain limit order book.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch(`https://clob.polymarket.com/book?token_id=${tokenId}`, {
              headers: {
                  'Accept': 'application/json',
                  'User-Agent': 'Mozilla/5.0...',
                  'Origin': 'https://polymarket.com'
              },
              signal: controller.signal // AbortController for timeout
          });
          const book = await res.json();
          ```
