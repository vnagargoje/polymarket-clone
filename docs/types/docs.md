# Types Documentation

## app/types
- **Description**: This folder is the **"Architect's Blueprint"** of the application. It contains the fundamental definitions (interfaces) that describe exactly what our data should look like. Whether it's a "Market," a "User Profile," or a "Comment," these blueprints ensure that every part of the app—from the server to the user's screen—is speaking the same language and using the same fields.
- **Subfolders**: None
- **Files**:
  - **index.ts**
    - **Purpose**: A centralized library of all data models used in the system.
    - **Key Logic**: 
        1. **Market Structure**: Defines the core fields for a prediction market, such as its ID, title, and total trading volume.
        2. **Outcome Mapping**: Describes the "choices" within a market (like YES/NO), including their live prices and blockchain-specific token IDs.
        3. **Standard Responses**: Provides a template (`ApiResponse`) so that every data request from the server includes the same consistent metadata (like total results and current page number).
    - **Code Snippet**:
      ```typescript
      // The Blueprint for a Prediction Market
      export interface Market {
          id: string;
          title: string;
          category: string;
          volume: number;
          outcomes: Outcome[]; // Links to another blueprint (see below)
          active: boolean;     // True if the market is open
          clobTokenIds?: string[]; // The actual IDs on the blockchain
      }

      // The Blueprint for a Choice (Outcome)
      export interface Outcome {
          id: string;
          name: string;
          price: number; // The probability for YES (ranging from 0.0 to 1.0)
          noPrice?: number; // The actual market price for the NO side
          clobTokenId?: string; // The token used for YES trading
          clobTokenIdNo?: string; // The token used for NO trading
      }
      ```
    - **APIs Used**: **TypeScript Interfaces**, **Enums**
