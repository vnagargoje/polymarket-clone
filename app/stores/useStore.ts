import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
    filter: {
        category: string | null;
        search: string;
        sortBy: 'volume' | 'endDate' | 'liquidity' | null;
    };
    user: {
        email: string | null;
    };
    trading: {
        isProxyDeployed: boolean;
        isApiEnabled: boolean;
        isTokensApproved: boolean;
        proxyAddress: string | null;
        apiKeys: {
            apiKey: string;
            secret: string;
            passphrase: string;
        } | null;
        isTermsAccepted: boolean;
        balance: number;
    };
    recentSearches: any[];
    addRecentSearch: (item: any) => void;
    removeRecentSearch: (id: string) => void;
    setFilter: (key: keyof AppState['filter'], value: string | null) => void;
    login: (email: string) => void;
    logout: () => void;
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
            },
            user: {
                email: null,
            },
            trading: {
                isProxyDeployed: false,
                isApiEnabled: false,
                isTokensApproved: false,
                proxyAddress: null,
                apiKeys: null,
                isTermsAccepted: false,
                balance: 0,
            },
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
            login: (email) => set({ user: { email } }),
            logout: () => set({ user: { email: null } }),
            resetFilters: () =>
                set({
                    filter: { category: null, search: '', sortBy: 'volume' },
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
                        apiKeys: null,
                        isTermsAccepted: false,
                        balance: 0,
                    },
                }),
        }),
        {
            name: 'polymarket-trading-storage',
            partialize: (state) => ({
                trading: state.trading,
                recentSearches: state.recentSearches
            }), // Persist trading and search history
        }
    )
);
