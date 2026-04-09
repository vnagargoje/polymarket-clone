# System Architecture

## Project Overview
This application is a high-performance **Prediction Market Platform** built on the Polygon blockchain. It allows users to trade on the outcome of real-world events (like "Who will win the election?") using USDC.

---

## The Tech Stack (The "Toolkit")
We use a modern, performance-first technology stack:

- **Framework**: **React Router v7** (The "Engine"). It handles Server-Side Rendering (SSR) for fast loading and SEO.
- **Styles**: **Tailwind CSS v4** (The "Paint"). Used for a sleek, glassmorphism dark-mode aesthetic.
- **Blockchain**: **Wagmi & Viem** (The "Vault"). Securely handles wallet connections and blockchain signatures.
- **State Management**: 
    - **Zustand**: Handles "Short-term Memory" (like search history and sidebar state).
    - **React Query Kit**: Handles "Server Data" (caching market details and prices). It provides an optimized way to create type-safe, reusable hooks for the entire app.
- **Validation**: **Zod** (The "Gatekeeper"). Ensures all data from external APIs is accurate and safe.

---

## Layered Architecture (The "Building Blocks")

The application is organized into several clear layers to keep the code clean and maintainable:

### 1. The Foundation (Providers)
Located in `app/providers/`. These wrap the entire app to provide global services like Themes, Database connections, and Web3 security.

### 2. The Communication Hub (Services & API Routes)
- **Services** (`app/services/`): The "Radio" tools the frontend uses to ask for data.
- **API Routes** (`app/routes/api/`): The "Control Center" that securely talks to big external databases (Polymarket, Binance) and handles the "Heavy Lifting."

### 3. The Logical Engine (Hooks & Stores)
- **Hooks** (`app/hooks/`): Reusable logic pieces.
    - **Query Hooks** (`app/hooks/queries/`): The dedicated engine for fetching and caching data (Markets, Orders, Comments) using React Query Kit.
- **Stores** (`app/stores/`): Central memory that persists data across page refreshes.

### 4. The Visual Layer (Components)
Located in `app/components/`. Organized by feature:
- **UI**: Basic building blocks (Buttons, Inputs).
- **Market**: Complex trading tools (Charts, Orderbooks).
- **Auth**: Onboarding flow for new users.

---

## Data Flow (How information moves)

1. **User Request**: A user visits a market page.
2. **Routing**: `app/routes.ts` maps the URL to a page file.
3. **Fetching**: The page uses a **Query Hook** (e.g., `useMarketsQuery`) or a **Real-time Hook** (e.g., `useRealTimePrices`) to get data.
4. **Proxying**: The hooks use our **Services** to talk to **API Routes**, which proxy the request to the blockchain to avoid CORS or regional blocking.
5. **Rendering**: The data is validated by **Zod**, saved in **React Query Kit**'s cache, and displayed using our **Components**.

---

## Key Design Principles
- **Mirroring**: Documentation structure matches the code structure exactly.
- **Security First**: All blockchain transactions are signed via user proxies for safety.
- **Performance**: Heavy data calculations happen on the server to keep the browser light and fast.
- **Dual-Accuracy Pricing**: The system explicitly tracks both "YES" and "NO" prices from the blockchain to ensure 100% accuracy in the trading UI.
