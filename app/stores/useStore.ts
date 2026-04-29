import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface OptimisticPosition {
    marketId: string;
    outcome: string; // 'YES' | 'NO'
    size: number;
    avgPrice: number;
    title?: string;
    conditionId?: string;
    endDate?: string;
    icon?: string;
    eventSlug?: string;
}

interface AppState {
    filter: {
        category: string | null;
        search: string;
        sortBy: 'volume' | 'endDate' | 'liquidity' | null;
        timeFilter: string | null;
        assetFilter: string | null;
        topFilter: string | null;
    };
    /** Currently connected wallet address (synced from wagmi via useWalletSync) */
    walletAddress: string | null;
    setWalletAddress: (address: string | null) => void;
    trading: {
        isProxyDeployed: boolean;
        isApiEnabled: boolean;
        isTokensApproved: boolean;
        proxyAddress: string | null;
        /**
         * Polymarket signature type for this account.
         *  0 = EOA (pure browser wallet, funder = EOA itself)
         *  1 = POLY_PROXY (legacy Polymarket proxy)
         *  2 = GNOSIS_SAFE (current Polymarket web proxy)
         * Derived from GET /data/proxy: if a proxy is returned, we use 2; otherwise 0.
         */
        signatureType: 0 | 1 | 2;
        apiKeys: {
            apiKey: string;
            secret: string;
            passphrase: string;
        } | null;
        isTermsAccepted: boolean;
        /** Live USDC balance in dollars — synced from chain via useWalletSync */
        balance: number;
    };
    optimisticPositions: OptimisticPosition[];
    applyOptimisticTrade: (trade: { marketId: string; outcome: string; shares: number; price: number; type: 'BUY' | 'SELL'; title?: string; conditionId?: string; endDate?: string; icon?: string; eventSlug?: string }) => void;
    clearOptimisticPositions: (marketId: string) => void;
    recentSearches: any[];
    addRecentSearch: (item: any) => void;
    removeRecentSearch: (id: string) => void;
    setFilter: (key: keyof AppState['filter'], value: string | null) => void;
    resetFilters: () => void;
    isSidebarOpen: boolean;
    toggleSidebar: () => void;
    setTradingState: (key: keyof AppState['trading'], value: any) => void;
    setTermsAccepted: (accepted: boolean) => void;
    resetTradingState: () => void;
}

export const useStore = create<AppState>()(
    persist(
        (set) => ({
            filter: {
                category: null,
                search: '',
                sortBy: 'volume',
                timeFilter: null,
                assetFilter: null,
                topFilter: null,
            },
            walletAddress: null,
            setWalletAddress: (address) => set({ walletAddress: address }),
            trading: {
                isProxyDeployed: false,
                isApiEnabled: false,
                isTokensApproved: false,
                proxyAddress: null,
                signatureType: 0,
                apiKeys: null,
                isTermsAccepted: false,
                balance: 0,
            },
            optimisticPositions: [],
            applyOptimisticTrade: ({ marketId, outcome, shares, price, type, title, conditionId, endDate, icon, eventSlug }) =>
                set((state) => {
                    const existing = state.optimisticPositions.find(
                        p => p.marketId === marketId && p.outcome === outcome
                    );
                    if (type === 'BUY') {
                        if (existing) {
                            const newSize = existing.size + shares;
                            const newAvg = ((existing.avgPrice * existing.size) + (price * shares)) / newSize;
                            return {
                                optimisticPositions: state.optimisticPositions.map(p =>
                                    p.marketId === marketId && p.outcome === outcome
                                        ? { ...p, size: newSize, avgPrice: newAvg }
                                        : p
                                )
                            };
                        }
                        return {
                            optimisticPositions: [...state.optimisticPositions, { marketId, outcome, size: shares, avgPrice: price, title, conditionId, endDate, icon, eventSlug }]
                        };
                    } else {
                        // SELL
                        if (!existing) return {};
                        const newSize = existing.size - shares;
                        if (newSize <= 0) {
                            return {
                                optimisticPositions: state.optimisticPositions.filter(
                                    p => !(p.marketId === marketId && p.outcome === outcome)
                                )
                            };
                        }
                        return {
                            optimisticPositions: state.optimisticPositions.map(p =>
                                p.marketId === marketId && p.outcome === outcome
                                    ? { ...p, size: newSize }
                                    : p
                            )
                        };
                    }
                }),
            clearOptimisticPositions: (marketId) =>
                set((state) => ({
                    optimisticPositions: state.optimisticPositions.filter(p => p.marketId !== marketId)
                })),
            recentSearches: [],
            addRecentSearch: (item) =>
                set((state) => {
                    const filtered = state.recentSearches.filter((s) => s.id !== item.id);
                    return {
                        recentSearches: [item, ...filtered].slice(0, 5),
                    };
                }),
            removeRecentSearch: (id) =>
                set((state) => ({
                    recentSearches: state.recentSearches.filter((s) => s.id !== id),
                })),
            setFilter: (key, value) =>
                set((state) => ({
                    filter: { ...state.filter, [key]: value },
                })),
            resetFilters: () =>
                set({
                    filter: { category: null, search: '', sortBy: 'volume', timeFilter: null, assetFilter: null, topFilter: null },
                }),
            isSidebarOpen: false,
            toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
            setTradingState: (key, value) =>
                set((state) => ({
                    trading: { ...state.trading, [key]: value },
                })),
            setTermsAccepted: (accepted) =>
                set((state) => ({
                    trading: { ...state.trading, isTermsAccepted: accepted },
                })),
            resetTradingState: () =>
                set({
                    trading: {
                        isProxyDeployed: false,
                        isApiEnabled: false,
                        isTokensApproved: false,
                        proxyAddress: null,
                        signatureType: 0,
                        apiKeys: null,
                        isTermsAccepted: false,
                        balance: 0,
                    },
                }),
        }),
        {
            name: 'polymarket-trading-storage',
            // Bump on breaking on-chain changes to force users through re-validation.
            //   v1 → v2 (2026-04-29): Polymarket cut over to CTF Exchange v2.
            //   Old `isTokensApproved=true` flags reference v1 contracts which
            //   are no longer used; clear so the modal re-checks against v2.
            version: 2,
            migrate: (persistedState: any, fromVersion) => {
                if (!persistedState || typeof persistedState !== 'object') return persistedState;
                if (fromVersion < 2 && persistedState.trading) {
                    persistedState.trading = {
                        ...persistedState.trading,
                        isTokensApproved: false,
                    };
                }
                return persistedState;
            },
            partialize: (state) => ({
                trading: state.trading,
                recentSearches: state.recentSearches
            }), // Persist trading state and search history; walletAddress is re-synced on mount
        }
    )
);
