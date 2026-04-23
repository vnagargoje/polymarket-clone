'use client';

import React from 'react';
import { useStore } from '~/stores/useStore';
import { cn } from '~/utils/utils';
import {
    Clock,
    LayoutGrid,
    Hash,
} from 'lucide-react';
import { useNavigate, useParams, useLocation } from 'react-router';

interface SidebarData {
    timeFilters: any[];
    topicFilters: any[];
    totalCount: number;
}

interface MarketSidebarProps {
    sidebarData: SidebarData | null;
    category: string | null;
}

export function MarketSidebar({ sidebarData, category }: MarketSidebarProps) {
    const navigate = useNavigate();
    const { sub, leaf } = useParams();
    const { filter, setFilter } = useStore();

    const activeFilter = filter.timeFilter || sub || leaf;
    const hasFilters = !!sidebarData && (
        (sidebarData.timeFilters?.length ?? 0) > 0 ||
        (sidebarData.topicFilters?.length ?? 0) > 0
    );

    // Don't render if there are no filters to show
    if (!hasFilters) return null;

    return (
        <aside className="w-[260px] flex-shrink-0 flex flex-col h-[calc(100vh-160px)] sticky top-40 lg:block hidden">
            <div className="flex flex-col h-full overflow-y-auto pr-4 custom-scrollbar gap-1">

                {/* 'All' Selection */}
                <button
                    onClick={() => {
                        navigate(category ? `/${category}` : '/');
                        setFilter('timeFilter', null);
                    }}
                    className={cn(
                        "flex items-center justify-between px-4 py-3 rounded-2xl transition-all duration-300 group relative mb-4",
                        (!activeFilter)
                            ? "bg-white/10 text-foreground ring-1 ring-white/10"
                            : "hover:bg-white/[0.04] text-muted-foreground hover:text-foreground"
                    )}
                >
                    <div className="flex items-center gap-3">
                        <LayoutGrid size={18} className={cn(
                            "transition-colors duration-300",
                            (!activeFilter) ? "text-surge-purple" : "text-muted-foreground/40"
                        )} />
                        <span className="text-[14px] font-bold">All Markets</span>
                    </div>
                    <span className="text-[12px] font-mono font-medium opacity-40">
                        {sidebarData?.totalCount || 0}
                    </span>
                </button>

                {/* 1. Timeframe Group */}
                {(sidebarData?.timeFilters?.length ?? 0) > 0 && (
                    <div className="mb-6">
                        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/40 px-4 mb-3 flex items-center justify-between">
                            Timeframe
                            <div className="w-12 h-px bg-white/5" />
                        </h3>
                        <div className="space-y-1">
                            {sidebarData!.timeFilters.map((tf: any) => (
                                <button
                                    key={tf.slug}
                                    onClick={() => {
                                        navigate(`/${category || 'all'}/${tf.slug}`);
                                    }}
                                    className={cn(
                                        "w-full flex items-center justify-between px-4 py-2.5 rounded-xl transition-all duration-200 group relative",
                                        sub === tf.slug
                                            ? "bg-white/5 text-foreground"
                                            : "hover:bg-white/[0.02] text-muted-foreground/70 hover:text-foreground"
                                    )}
                                >
                                    <div className="flex items-center gap-3">
                                        <Clock size={16} className={cn(
                                            "transition-colors",
                                            sub === tf.slug ? "text-surge-purple" : "text-muted-foreground/30 group-hover:text-muted-foreground/60"
                                        )} />
                                        <span className="text-[13px] font-bold">{tf.label}</span>
                                    </div>
                                    <span className="text-[11px] font-mono opacity-50 group-hover:opacity-80 transition-opacity">
                                        {tf.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* 2. Topics / Hierarchical Groups */}
                {(sidebarData?.topicFilters?.length ?? 0) > 0 && (
                    <div className="mb-6">
                        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/40 px-4 mb-3 flex items-center justify-between">
                            {filter.category === 'Crypto' ? 'Assets' : 'Sub-categories'}
                            <div className="w-12 h-px bg-white/5" />
                        </h3>
                        <div className="space-y-1">
                            {sidebarData!.topicFilters.map((group: any) => (
                                <SidebarGroup
                                    key={group.slug}
                                    group={group}
                                    category={category}
                                    activeSub={sub}
                                    activeLeaf={leaf}
                                    setFilter={setFilter}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 4px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.05);
                    border-radius: 10px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.1); }
            `}</style>
        </aside>
    );
}

function SidebarGroup({ group, category, activeSub, activeLeaf, setFilter }: { group: any, category: string | null, activeSub?: string, activeLeaf?: string, setFilter: any }) {
    const navigate = useNavigate();
    const hasChildren = group.children && group.children.length > 0;
    const isGroupActive = activeSub === group.slug || group.children?.some((c: any) => c.slug === activeLeaf);

    // Accordion state (expanded if active or if user clicks)
    const [isOpen, setIsOpen] = React.useState(isGroupActive);

    // Auto-expand if the group becomes active via external navigation
    React.useEffect(() => {
        if (isGroupActive) setIsOpen(true);
    }, [isGroupActive]);

    if (!hasChildren) {
        return (
            <button
                key={group.slug}
                onClick={() => {
                    navigate(`/${category}/${group.slug}`);
                    setFilter('timeFilter', null);
                }}
                className={cn(
                    "w-full flex items-center justify-between px-4 py-2.5 rounded-xl transition-all duration-200 group relative",
                    activeSub === group.slug
                        ? "bg-white/10 text-foreground ring-1 ring-white/10 shadow-[0_4px_12px_rgba(0,0,0,0.1)]"
                        : "hover:bg-white/[0.04] text-muted-foreground/70 hover:text-foreground"
                )}
            >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-5 h-5 rounded-full bg-white/5 flex items-center justify-center overflow-hidden shrink-0 border border-white/5">
                        {group.image ? (
                            <img src={group.image} className="w-full h-full object-cover" alt="" />
                        ) : (
                            <Hash size={12} className={cn("transition-colors", activeSub === group.slug ? "text-surge-purple" : "text-muted-foreground/30")} />
                        )}
                    </div>
                    <span className="text-[13px] font-bold truncate">{group.label}</span>
                </div>
                <span className="text-[11px] font-mono opacity-50 group-hover:opacity-80 transition-opacity">
                    {group.count}
                </span>
            </button>
        );
    }

    // Hierarchical Group (Accordion)
    return (
        <div className="space-y-1">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={cn(
                    "w-full flex items-center justify-between px-4 py-2.5 rounded-xl transition-all duration-200 group relative",
                    isGroupActive && activeSub !== group.slug
                        ? "text-foreground bg-white/[0.02]"
                        : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                )}
            >
                <div className="flex items-center gap-3">
                    <div className={cn(
                        "w-1 h-4 rounded-full transition-all duration-300",
                        isGroupActive ? "bg-surge-purple shadow-[0_0_8px_rgba(168,85,247,0.5)]" : "bg-transparent"
                    )} />
                    <span className="text-[14px] font-bold">{group.label}</span>
                </div>
                <div className="flex items-center gap-2">
                    {/* <span className="text-[11px] font-mono opacity-50">{group.count}</span> */}
                    <svg
                        className={cn("w-4 h-4 text-muted-foreground/30 transition-transform duration-300", isOpen ? "rotate-180" : "rotate-0")}
                        fill="none" viewBox="0 0 24 24" stroke="currentColor"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                </div>
            </button>

            {isOpen && (
                <div className="pl-6 space-y-1 mt-1 border-l border-white/5 ml-6">
                    {group.children.map((child: any) => {
                        const isChildActive = activeLeaf === child.slug;
                        return (
                            <button
                                key={child.slug}
                                onClick={() => {
                                    navigate(`/${category}/${group.slug}/${child.slug}`);
                                    setFilter('timeFilter', null);
                                }}
                                className={cn(
                                    "w-full flex items-center justify-between px-4 py-2 rounded-lg transition-all duration-200 group",
                                    isChildActive
                                        ? "text-surge-purple bg-surge-purple/[0.04]"
                                        : "text-muted-foreground/80 hover:text-foreground hover:bg-white/[0.04]"
                                )}
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    {child.image ? (
                                        <img src={child.image} className="w-4 h-4 object-cover rounded-sm" alt="" />
                                    ) : (
                                        <div className="w-1 h-1 rounded-full bg-current opacity-50" />
                                    )}
                                    <span className="text-[12px] font-bold truncate tracking-tight">{child.label}</span>
                                </div>
                                <span className="text-[10px] font-mono opacity-50 group-hover:opacity-80 transition-opacity">{child.count}</span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
