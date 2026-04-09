# Routes Documentation

## app/routes
- **Description**: Top-level page routes that define the application's core navigation and data loading entry points.
- **Subfolders**: `api`, `market`
- **Files**:
  - **_index.tsx**
    - **Purpose**: Home page for market discovery.
    - **Key Logic**: Manages infinite scrolling, global category filtering, and sorting for the main market grid.
    - **APIs Used**: **useInfiniteQuery**, **getMarkets**, **useStore**
  - **portfolio.tsx**
    - **Purpose**: Dashboard for user performance tracking.
    - **Key Logic**: Aggregates data from profiles and positions endpoints to calculate real-time PnL and trade statistics.
    - **APIs Used**: **useAccount**, **useSearchParams**, **getPublicProfile**, **getPositions**
