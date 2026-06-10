# Trading Onboarding Guard Fixes

This document summarizes the changes made to stabilize the trading onboarding flow and prevent the Deposit/Enable-Trading modal from reopening for already onboarded users.

## Summary of Changes

### 1. Centralized Trading Guards
Created `app/services/trading/guards.ts` to host the source of truth for trading readiness.
- `isOnboardingRequired(trading, address)`: Validates fundamental infrastructure (Proxy, API Keys, Approvals). It prioritizes these over transient state machine flags.
- `isDepositRequired(trading, requiredAmount)`: Checks if a deposit is actually needed for the current trade, preventing the onboarding flow from triggering just because of a zero balance.

### 2. State Persistence
- Integrated `hasCompletedOnboarding` into the persistent store (`useStore.ts`).
- **Auto-Completion**: The system now automatically marks onboarding as complete when:
  - The `useEnableTrading` state machine reaches the `ready` state.
  - A user successfully executes their first trade via `placeOrder`.
  - The user clicks "Start Trading" at the end of the onboarding stepper.

### 3. Modal Reopening Prevention
- **Market Page**: Updated `handleTradeClick` to use the new guards. It now distinguishes between "Infrastructure Setup" (Onboarding) and "Funding" (Deposit). Users who have completed setup will never see the onboarding steps again, even if they need to deposit more funds.
- **Deposit Modal**: Refactored the internal logic to avoid blocking returning users. Step 2 (Deposit) is now considered "done" for the sake of the UI flow if the user has completed onboarding previously, even if their current balance is zero.
- **Fixed ReferenceError**: Resolved a crash in the `DepositModal` caused by an orphaned variable reference (`hasCompletedOnboarding`) after refactoring.
- **Terms Modal**: Updated the transition from Terms to Onboarding to use the same centralized guard.

### 4. Logic Fixes
- Fixed a bug in `DepositModal` where a zero balance would force the UI back to "Step 2" of onboarding, hiding the API and Approval states even for returning users.
- Added `hasCompletedOnboarding` as a final fallback in all guards to ensure the UI survives page refreshes and state resets.

## Files Modified

- `app/stores/useStore.ts`: Exported `AppState` and ensured `hasCompletedOnboarding` is properly handled.
- `app/hooks/useEnableTrading.ts`: Added logic to set `hasCompletedOnboarding` upon reaching `ready` state.
- `app/hooks/use-trading.ts`: Added logic to set `hasCompletedOnboarding` after successful trade and exported `isTradingReady`.
- `app/services/trading/guards.ts`: (New File) Centralized guard logic.
- `app/routes/market/$id.tsx`: Updated `handleTradeClick` and `TermsModal` logic.
- `app/components/Modals/DepositModal.tsx`: Refactored onboarding stepper and step detection logic.

## Logic Update Detail

| Condition | Old Behavior | New Behavior |
|---|-|---|
| **Zero Balance (Returning User)** | Triggers Onboarding Step 2 | Triggers Funding View (No Stepper) |
| **After Refresh** | Might re-trigger onboarding steps | Uses persistent flag to skip setup |
| **Successive Trades** | Might reopen deposit modal | Directly executes trade flow |
| **Missing Approvals** | Might get stuck in loop | Correctly detects and prompts Step 3/4 |
