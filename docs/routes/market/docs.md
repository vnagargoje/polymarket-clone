# Market Routes Documentation

## app/routes/market
- **Description**: Handles dynamic page rendering for individual prediction markets.
- **Subfolders**: None
- **Files**:
  - **$id.tsx**
    - **Purpose**: Detailed interactive view for a single market.
    - **Key Logic**: 
        1. **Data Orchestration**: Coordinates real-time price streams, deep order books, and interactive charting in one view.
        2. **Dual-Outcome Pricing**: Implements a high-accuracy fallback system. It attempts to fetch an explicit "NO" price from the blockchain first; if that specific data point is missing, it intelligently calculates the price as `1 - YES price`.
        3. **Trading State**: Manages the transitions between various "Buy/Sell" and "Market/Limit" order types.
    - **APIs Used**: **useLoaderData**, **useParams**, **useRealTimePrices**, **useMarketsQuery**
