'use client';

import { useStore } from '~/stores/useStore';
import { cn } from '~/utils/utils';

interface SidebarData {
    timeFilters: any[];
    topicFilters: any[];
    totalCount: number;
}

interface MarketSubFiltersProps {
    sidebarData: SidebarData | null;
}

const GENERAL_FILTERS = [
    { key: null, label: 'All' },
    { key: 'up-down', label: 'Up / Down' },
    { key: 'above-below', label: 'Above / Below' },
    { key: 'price-range', label: 'Price Range' },
    { key: 'hit-price', label: 'Hit Price' },
];

export function MarketSubFilters({ sidebarData }: MarketSubFiltersProps) {
    const { filter, setFilter } = useStore();

    const isTimeframeMode = !!filter.timeFilter;
    const isCryptoCategory = !!filter.category && (filter.category === 'all' || filter.category.toLowerCase() === 'crypto');
    const activeTitle = !isCryptoCategory
        ? (filter.assetFilter ?? (filter.category
            ? filter.category.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
            : null))
        : null;

    if (!isCryptoCategory && !isTimeframeMode && !activeTitle) return null;

    const handleGeneralFilter = (key: string | null) => {
        setFilter('topFilter', key);
        setFilter('assetFilter', null);
    };

    if (isTimeframeMode) {
        return (
            <div className="mb-4">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">{filter.timeFilter} Crypto</h2>
            </div>
        );
    }

    if (!isCryptoCategory && !isTimeframeMode) {
        return (
            <div className="mb-4">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">{activeTitle}</h2>
            </div>
        );
    }

    return (
        <div className="flex items-center gap-2 mb-8 overflow-x-auto no-scrollbar pb-2 mask-fade-right">
            {/* General filter pills — crypto category only */}
            {isCryptoCategory && GENERAL_FILTERS.map((gf) => {
                const isActive = filter.topFilter === gf.key;
                return (
                    <button
                        key={gf.key ?? 'all'}
                        onClick={() => handleGeneralFilter(gf.key)}
                        className={cn(
                            "px-4 py-2 rounded-full text-[13px] font-bold transition-all whitespace-nowrap border shrink-0",
                            isActive
                                ? "bg-surge-purple text-white border-surge-purple shadow-lg shadow-surge-purple/20"
                                : "bg-white/5 text-muted-foreground border-white/5 hover:bg-white/10 hover:text-foreground"
                        )}
                    >
                        {gf.label}
                    </button>
                );
            })}

        </div>
    );
}
