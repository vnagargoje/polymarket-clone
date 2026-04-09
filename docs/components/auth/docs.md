# Auth Documentation

## app/components/auth
- **Description**: This directory handles the complex process of "Onboarding" new users—converting a simple wallet connection into a fully functional trading account.
- **Subfolders**: None
- **Files**:
  - **login-modal.tsx**
    - **Purpose**: The primary entry point for users to connect their wallets and begin the registration process.
    - **Key Logic**: 
        1. Displays a "Welcome" screen with the app's key value propositions.
        2. Triggers the wallet connection modal.
        3. Redirects to the onboarding flow once a wallet is detected.
    - **APIs Used**: **RainbowKit**, **Wagmi**

  - **onboarding-modal.tsx**
    - **Purpose**: A guided, multi-step wizard that enables on-chain trading.
    - **Key Logic**: 
        1. **Step 1 (Register)**: Collects a signature to deploy a proxy wallet.
        2. **Step 2 (Enable)**: Secures a session-based API key.
        3. **Step 3 (Approve)**: Executes a USDC transaction to authorize trading liquidity.
    - **Code Snippet**:
      ```typescript
      // Handling the 3-step automatic onboarding flow
      const steps = [
          { title: "Create Proxy", action: deployProxy, check: trading.isProxyDeployed },
          { title: "Enable API", action: deriveApiKeys, check: trading.isApiEnabled },
          { title: "Approve USDC", action: approveTokens, check: trading.isTokensApproved },
      ];
      ```
    - **APIs Used**: **useEnableTrading (Hook)**, **Framer Motion (for transitions)**
