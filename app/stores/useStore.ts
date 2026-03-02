import { create } from 'zustand';

interface AppState {
    filter: {
        category: string | null;
        search: string;
        sortBy: 'volume' | 'endDate' | 'liquidity' | null;
    };
    setFilter: (key: keyof AppState['filter'], value: string | null) => void;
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
    setFilter: (key, value) =>
        set((state) => ({
            filter: { ...state.filter, [key]: value },
        })),
    resetFilters: () =>
        set({
            filter: { category: null, search: '', sortBy: 'volume' },
        }),
    isSidebarOpen: false,
    toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
}));
