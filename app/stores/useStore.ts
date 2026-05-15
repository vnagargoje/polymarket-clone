import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
    TradingAccountClass,
    TradingNextAction,
    TradingOnboardingStatus,
} from '~/types';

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

export interface AppState {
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
        ownerAddress: string | null;
        depositWalletAddress: string | null;
        isWalletReady: boolean;
        isApprovalsReady: boolean;
        isProxyDeployed: boolean;
        isApiEnabled: boolean;
        isTokensApproved: boolean;
        proxyAddress: string | null;
        /**
         * Polymarket signature type for this account.
         *  0 = EOA (pure browser wallet, funder = EOA itself)
         *  2 = POLY_GNOSIS_SAFE (Polymarket-provisioned Gnosis Safe)
         *  3 = POLY_1271 (deposit wallet, the new path for new API users)
         */
        signatureType: 0 | 2 | 3;
        apiKeys: {
            apiKey: string;
            secret: string;
            passphrase: string;
        } | null;
        isTermsAccepted: boolean;
        /** Live USDC balance in dollars — synced from chain via useWalletSync */
        balance: number;
        onboardingStatus: TradingOnboardingStatus;
        nextRequiredAction: TradingNextAction;
        accountClass: TradingAccountClass;
        lastError: string | null;
        lastResolvedAt: number | null;
        setupStatusMessage: string; // User-friendly message during proxy provisioning
        hasCompletedOnboarding: boolean;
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
                ownerAddress: null,
                depositWalletAddress: null,
                isWalletReady: false,
                isApprovalsReady: false,
                isProxyDeployed: false,
                isApiEnabled: false,
                isTokensApproved: false,
                proxyAddress: null,
                signatureType: 0,
                apiKeys: null,
                isTermsAccepted: false,
                balance: 0,
                onboardingStatus: 'disconnected',
                nextRequiredAction: 'connect_wallet',
                accountClass: 'unknown',
                lastError: null,
                lastResolvedAt: null,
                setupStatusMessage: '',
                hasCompletedOnboarding: false,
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
                        ownerAddress: null,
                        depositWalletAddress: null,
                        isWalletReady: false,
                        isApprovalsReady: false,
                        isProxyDeployed: false,
                        isApiEnabled: false,
                        isTokensApproved: false,
                        proxyAddress: null,
                        signatureType: 0,
                        apiKeys: null,
                        isTermsAccepted: false,
                        balance: 0,
                        onboardingStatus: 'disconnected',
                        nextRequiredAction: 'connect_wallet',
                        accountClass: 'unknown',
                        lastError: null,
                        lastResolvedAt: null,
                        setupStatusMessage: '',
                        hasCompletedOnboarding: false,
                    },
                }),
        }),
        {
            name: 'polymarket-trading-storage',
            // Bump on breaking on-chain changes to force users through re-validation.
            //   v1 → v2 (2026-04-29): Polymarket cut over to CTF Exchange v2.
            //   v3 → v4 (2026-05-05): Reverted sigType from POLY_1271 (3) back
            //     to POLY_GNOSIS_SAFE (2). Polymarket-provisioned proxies are
            //     Gnosis Safes and the official docs only document types 0/1/2.
            //     sigType=3 caused CLOB to reject orders ("the order signer
            //     address has to be the address of the API KEY") because that
            //     path expects an ERC-7739 wrapped sig with signer=wallet
            //     contract, not the EOA-as-signer flow we actually use.
            //   v4 -> v5 (2026-05-07): Added explicit frontend onboarding
            //     state machine fields for status/action/account classification.
            version: 5,
            migrate: (persistedState: any, fromVersion) => {
                if (!persistedState || typeof persistedState !== 'object') return persistedState;
                if (fromVersion < 2 && persistedState.trading) {
                    persistedState.trading = {
                        ...persistedState.trading,
                        isTokensApproved: false,
                    };
                }
                if (persistedState.trading) {
                    const t = persistedState.trading;
                    persistedState.trading = {
                        ...t,
                        ownerAddress: t.ownerAddress ?? null,
                        depositWalletAddress: t.depositWalletAddress ?? t.proxyAddress ?? null,
                        isWalletReady: t.isWalletReady ?? !!t.isProxyDeployed,
                        isApprovalsReady: t.isApprovalsReady ?? !!t.isTokensApproved,
                        // Force everyone back to GNOSIS_SAFE (2) regardless of
                        // any prior persisted value. Order signing is the same
                        // shape, only the type tag changes — no re-approval
                        // needed, but clear API keys so deriveApiKeys re-runs
                        // (cheap and avoids any stale-creds edge cases).
                        signatureType: 2,
                        onboardingStatus: t.onboardingStatus ?? 'disconnected',
                        nextRequiredAction: t.nextRequiredAction ?? 'connect_wallet',
                        accountClass: t.accountClass ?? 'unknown',
                        lastError: t.lastError ?? null,
                        lastResolvedAt: t.lastResolvedAt ?? null,
                        setupStatusMessage: t.setupStatusMessage ?? '', // Phase 3: Proxy provisioning status messages
                        hasCompletedOnboarding: t.hasCompletedOnboarding ?? false,
                        ...(fromVersion < 4 ? { apiKeys: null, isApiEnabled: false } : {}),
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
