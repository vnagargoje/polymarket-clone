# Stores Documentation

## app/stores
- **Description**: This folder is the **"Short-Term Memory"** of the application. It acts as a central warehouse for all the information the app needs to remember as you navigate between pages—like what you searched for, which category you selected, and whether your wallet is fully set up for trading. Because it uses a feature called **"Persistence,"** it can even remember these details if you refresh the page or come back later.
- **Subfolders**: None
- **Files**:
  - **useStore.ts**
    - **Purpose**: The single source of truth for the entire app's state.
    - **Key Logic**: 
        1. **Data Grouping**: Organizes information into clean groups like `filter` (for searching), `user` (for account info), and `trading` (for blockchain security).
        2. **Partial Persistence**: Instead of saving everything, it specifically "persists" (saves to your browser) your trading state and recent searches, so you don't lose your setup.
        3. **Global Actions**: Provides simple functions (like `login`, `setFilter`, or `toggleSidebar`) that any part of the website can use to change the global state.
    - **Code Snippet**:
      ```typescript
      // How the store remembers and updates trading information
      export const useStore = create(
          persist(
              (set) => ({
                  trading: {
                      isProxyDeployed: false,
                      isApiEnabled: false,
                      // ... other trading variables
                  },
                  // Function to update any piece of the trading state
                  setTradingState: (key, value) =>
                      set((state) => ({
                          trading: { ...state.trading, [key]: value },
                      })),
              }),
              {
                  name: 'polymarket-trading-storage',
                  // Only save specific items to the browser's memory
                  partialize: (state) => ({
                      trading: state.trading,
                      recentSearches: state.recentSearches
                  }),
              }
          )
      );
      ```
    - **APIs Used**: **Zustand**, **Persist Middleware**
