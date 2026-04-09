# Modals Documentation

## app/components/Modals
- **Description**: Specialized modals that handle specific functional interactions like account setup.
- **Subfolders**: None
- **Files**:
  - **EnableTradingModal.tsx**
    - **Purpose**: Onboarding wizard for the Polymarket CLOB trading system.
    - **Key Logic**: Coordinates a sequenced flow of three on-chain/API actions.
    - **APIs Used**: **useEnableTrading** (Hook), **useStore**, **framer-motion**
  - **TermsModal.tsx**
    - **Purpose**: Displays and tracks acceptance of legal agreements.
    - **Key Logic**: Standard informational overlay with confirmation tracking.
    - **APIs Used**: **Dialog UI Component**
