# Main Application Files (Root)

This document covers the core entrypoints and configuration files at the root of the React Router v7 application. These files bootstrap the application, configure routing, manage server-side rendering (SSR), and set up the global styling system.

---

## 1. app/root.tsx

- **Purpose**: The **"Outer Shell"** or Global Layout of the entire application. It defines the HTML document, mounts global providers, synchronizes wallet states, and acts as the top-level error boundary.
- **Key Logic**: 
  1. **Server Environment Injection**: The server loader fetches configuration values (e.g. `POLY_NATIVE_WALLET_FLOW`) and serializes them into `window.ENV` on the client side to avoid configuration mismatch.
  2. **Central Providers**: Injects vital layers:
     - `QueryProvider` (React Query Kit) for cached data management.
     - `AppWeb3Provider` (Wagmi, Viem, RainbowKit) for Web3 wallet and RPC connections.
     - `ThemeProvider` (next-themes) for persistent theme configurations (dark mode by default).
  3. **Wallet Sync Gate**: Mounts the `<WalletSyncGate>` component which executes the `useWalletSync()` hook, bridging Wagmi's wallet connections and on-chain balance updates directly into the Zustand global store.
  4. **Global Layout & Structure**: Wraps every page inside a responsive shell containing the global `<Navbar />`, `<Footer />`, and the `<Toaster />` notification tray.
  5. **Safety Net Boundary**: The `<ErrorBoundary>` catches uncaught route crashes, rendering a clean, localized error message while mapping detailed stack traces in local development.

### Code Structure
```tsx
export function Layout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className="dark" suppressHydrationWarning>
            <head>
                <Meta />
                <Links />
            </head>
            <body className="font-sans antialiased min-h-screen bg-background" suppressHydrationWarning>
                <QueryProvider>
                    <AppWeb3Provider>
                        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
                            <WalletSyncGate>
                                <div className="relative flex min-h-screen flex-col">
                                    <Navbar />
                                    <div className="flex-1">{children}</div>
                                    <Footer />
                                </div>
                                <Toaster />
                            </WalletSyncGate>
                        </ThemeProvider>
                    </AppWeb3Provider>
                </QueryProvider>
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}
```

---

## 2. app/routes.ts

- **Purpose**: The **"GPS / Map"** of the application. It maps browser URL paths to page components or server-side API endpoints.
- **Key Routing Blocks**:
  - **Pages**:
    - `/` → Home page (`_index.tsx`).
    - `/event/:slug` & `/market/:id` → Market details page (`routes/market/$id.tsx`).
    - `/portfolio` → Portfolio details page (`routes/portfolio.tsx`).
    - Dynamic Category Routing → `:category`, `:category/:sub`, and `:category/:sub/:leaf` layouts.
  - **External API Proxies**:
    - `/api/clob/*` → Standard CLOB endpoint proxies.
    - `/api/data/*` → Wildcard proxies to Polymarket's data API.
    - `/api/relayer/*` → Proxies to the custom transaction relayer.
    - `/api/binance/*` → Proxies to Binance endpoints for charting OHLC data.
  - **Internal Services**:
    - `/api/trade` → Order submission, order cancellation, and balance updates.
    - `/api/trading-wallet` → Resolves owner address to Polymarket proxy address.
    - `/api/live-price/:tokenId` → Fetches current pricing (midpoint, book, or trades).

---

## 3. app/entry.client.tsx & app/entry.server.tsx

- **Purpose**: Hydration and SSR handlers.
- **Key Logic**:
  - **Server Entry**: Renders the application to a stream (`renderToPipeableStream`) during request time, injecting the required markup and headers for speed and search engine optimization (SEO).
  - **Client Entry**: Re-evaluates the server-generated HTML shell, executing `hydrateRoot()` to make the markup active and interactive within the user's browser.

---

## 4. app/globals.css

- **Purpose**: Main Tailwind CSS stylesheet.
- **Key Logic**: Defines standard CSS variables (fonts, backgrounds, borders, card styles, and animations), establishes the global glassmorphism aesthetics, and imports typography styling rules (Inter font weights `100` through `900`).
