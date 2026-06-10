# Components Documentation — `app/components/`

This document details the modular user interface component system of the prediction market platform. All components are styled using Tailwind CSS and follow strict responsive, dark-mode glassmorphism design principles.

---

## 1. Global Themes: `app/components/theme-provider.tsx`

- **Purpose**: Global dark/light theme wrapper utilizing `next-themes`.
- **Key Logic**: Disables transitions during hydration to prevent flickering and applies the `.dark` class to the `<html>` root for consistent styles.

---

## 2. Directory & Modules Breakdown

### A. Auth Components (`app/components/auth/`)
- **Key File**: `onboarding-modal.tsx`
- **Purpose**: Manages the terms of service acceptance workflow. Restricts interaction until standard regulatory terms are agreed to.

### B. Layout Components (`app/components/layout/`)
- **Key Files**:
  - `navbar.tsx` & `footer.tsx`: The primary navigation shells.
  - `category-bar.tsx`: Sells the available market verticals (Crypto, Politics, Science, Pop Culture) to home page queries.
  - `stats-bar.tsx`: Displays rolling volume statistics and live system time.
  - `search-bar.tsx`: Triggers real-time searches via `/api/search` using debounced input flows.
  - `wallet-pill.tsx`: Connects directly with RainbowKit and shows the user's active address.
  - `user-dropdown.tsx`: Dropdown selector containing wallet diagnostics and disconnect hooks.

### C. Market Components (`app/components/market/`)
The engine of the trading UI. It maps live token prices and order book state recursively:
- **Major Files**:
  - `price-chart.tsx`: Renders a custom Area chart of Yes/No probabilities over time using `Recharts` (sourced from `/api/price-history/*`).
  - `multi-outcome-chart.tsx`: Handles multi-line chart comparisons for categorical outcomes.
  - `order-book.tsx`: Visualizes real-time Bids/Asks depth (depth bars derived relative to maximum sizing: `style={{ width: '${depth}%' }}`).
  - `market-card.tsx`: Renders individual event lists showing daily percentage swings, dynamic outcomes, and volume markers.
  - `market-sidebar.tsx`: **The Trading Slip Panel**. Integrates buy/sell sliders, limit/market sliders, price calculations, and the Step-by-Step Enable Trading onboarding wizard.
  - `recurring-market-view.tsx`: Focuses on rolling price ranges and timeframe intervals.
  - `market-holders.tsx` & `market-positions.tsx`: Tab grids showing contract diagnostics, holdings, and top-tier whales.
  - `comment-section.tsx` & `market-comments.tsx`: Sourced from `/api/comments` to display social discussions.

### D. Modals (`app/components/Modals/`)
Guides users through on-chain preparation and funding:
- **Major Files**:
  - `EnableTradingModal.tsx`: The step-by-step state machine wizard (Register Wallet, Enable API, Approve Tokens) driven by `useEnableTrading`.
  - `DepositModal.tsx`: Displays bridging inputs (Bridged USDC.e to wrapped V2 pUSD via the custom `CollateralOnramp` wrap on Polygon).
  - `TermsModal.tsx`: Regulatory warning details.

### E. Portfolio (`app/components/portfolio/`)
Displays holding grids and financial summaries:
- **Major Files**:
  - `portfolio-stats.tsx`: Displays total asset value, unrealized profit & loss (PnL), and transaction counts.
  - `portfolio-table.tsx`: Renders active outcome positions, average purchase cost, current market price, and immediate Sell shortcuts.

### F. UI Elements (`app/components/ui/`)
Atomic components following clean styling abstractions.
- **Files**: `button.tsx`, `card.tsx`, `dialog.tsx`, `sheet.tsx`, `toast.tsx`, `tabs.tsx`, `scroll-area.tsx`, `dropdown-menu.tsx`.

---

## 3. Data Flow within the Trading Panel (`market-sidebar.tsx`)

```
               User enters share count or dollar budget
                                 │
                                 ▼
                     computeBuy/SellAmounts()
            (rounds sizes to matching market tickSize)
                                 │
                                 ▼
                Validates: EOA balance >= makerAmount
                                 │
                                 ▼
         If invalid: show "Deposit" / "Enable Trading" wizard
                                 │
                                 ▼
            EOA signs typed EIP-712 Order payload
                                 │
                                 ▼
         POST payload to /api/trade -> Matches on CLOB
```
