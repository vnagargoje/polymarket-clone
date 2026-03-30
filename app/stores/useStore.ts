import { create } from 'zustand';

interface AppState {
    filter: {
        category: string | null;
        search: string;
        sortBy: 'volume' | 'endDate' | 'liquidity' | null;
    };
    user: {
        email: string | null;
    };
    setFilter: (key: keyof AppState['filter'], value: string | null) => void;
    login: (email: string) => void;
    logout: () => void;
    resetFilters: () => void;
    isSidebarOpen: boolean;
    toggleSidebar: () => void;
}

export const useStore = create<AppState>((set) => ({
    filter: {
        category: null,
        search: '',
        sortBy: 'volume',
    },
    user: {
        email: null,
    },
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
}));
