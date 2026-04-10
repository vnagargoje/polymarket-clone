# Portfolio Components Documentation

## app/components/portfolio
- **Description**: Components used to display a user's private trading history, including open positions, profits, and overall win rate.
- **Subfolders**: None
- **Files**:
  - **portfolio-stats.tsx**
    - **Purpose**: A "Top-line" summary of account performance.
    - **Key Logic**: Displays critical numbers like "Total Value", "Win Rate", and "Profit/Loss (PnL)".
    - **APIs Used**: **Intl.NumberFormat**

  - **portfolio-table.tsx**
    - **Purpose**: A massive, tabbed table for managing active bets and past results.
    - **Key Logic**: 
        1. **Tab Filtering**: Switches between "Active Polls" and "Poll History" using URL state.
        2. **Status Colors**: Dynamically highlights "YES" (Green) and "NO" (Red) outcomes and their respective profit states.
    - **Code Snippet**:
      ```typescript
      // Conditional styling for position outcome and PnL
      const pnlColor = pnl >= 0 ? 'text-green-500' : 'text-red-500';
      const outcomeLabel = isYes ? 'YES' : 'NO';
      const indicator = pnl >= 0 ? '+' : '';
      ```
    - **APIs Used**: **Shadcn UI (Tabs, Table)**, **lucide-react**
