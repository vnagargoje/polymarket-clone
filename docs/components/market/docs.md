# Market Components Documentation

## app/components/market
- **Description**: The largest component library in the app, responsible for showing charts, betting slips, and market statistics.
- **Subfolders**: `charts`, `orderbook`, `trading-pannel`
- **Files**:
  - **charts/market-price-chart.tsx**
    - **Purpose**: A financial area chart showing how the "Yes" probability has changed over time.
    - **Key Logic**: 
        1. Takes historical data points from the API.
        2. Formats timestamps for different timeframes (1h, 1d, 1m).
        3. Visualizes the price with a gradient-filled area chart.
    - **APIs Used**: **Recharts**, **date-fns**

  - **orderbook/orderbook-table.tsx**
    - **Purpose**: A real-time visualization of all "Buy" and "Sell" orders for a market.
    - **Key Logic**: 
        1. Maps raw orders into two columns (Bids vs Asks).
        2. **Relative Depth Bar**: Calculates the percentage of total liquidity at each price to draw a background bar, giving a quick visual sense of market depth.
    - **Code Snippet**:
      ```typescript
      // Visualizing relative liquidity depth
      const maxVolume = Math.max(...bids.map(b => b.size), ...asks.map(a => a.size));
      const depthPercent = (size / maxVolume) * 100;
      // Used to set width of background div: style={{ width: `${depthPercent}%` }}
      ```
    - **APIs Used**: **Tailwind CSS**, **Lucide Icons**
