'use client';

import React from 'react';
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

export function MarketSubFilters({ sidebarData }: MarketSubFiltersProps) {
    const { filter, setFilter } = useStore();

    // Show TOP topics/assets as quick filter tabs
    const subTags = sidebarData?.topicFilters?.slice(0, 10) || [];
    const timeShortcuts = sidebarData?.timeFilters?.slice(0, 3) || [];

    if (!subTags.length && !timeShortcuts.length && !filter.assetFilter && !filter.timeFilter) return null;

    return (
        <div className="flex items-center gap-2 mb-8 overflow-x-auto no-scrollbar pb-2 mask-fade-right">
            {/* 'All' Tab */}
            {/* <button
                onClick={() => {
                    setFilter('assetFilter', null);
                    setFilter('timeFilter', null);
                }}
                className={cn(
                    "px-4 py-2 rounded-full text-[13px] font-bold transition-all whitespace-nowrap border shrink-0",
                    (!filter.assetFilter && !filter.timeFilter)
                        ? "bg-surge-purple text-white border-surge-purple shadow-lg shadow-surge-purple/20"
                        : "bg-white/5 text-muted-foreground border-white/5 hover:bg-white/10 hover:text-foreground"
                )}
            >
                All
            </button> */}

            {/* Time Shortcuts (Daily/Weekly if available) */}
            {timeShortcuts.map((tf: any) => (
                <button
                    key={tf.slug}
                    onClick={() => {
                        setFilter('timeFilter', tf.label);
                        setFilter('assetFilter', null);
                    }}
                    className={cn(
                        "px-4 py-2 rounded-full text-[13px] font-bold transition-all whitespace-nowrap border shrink-0",
                        filter.timeFilter === tf.label
                            ? "bg-surge-purple text-white border-surge-purple shadow-lg shadow-surge-purple/20"
                            : "bg-white/5 text-muted-foreground border-white/5 hover:bg-white/10 hover:text-foreground"
                    )}
                >
                    {tf.label}
                </button>
            ))}

            {subTags.length > 0 && (
                <div className="w-[1px] h-4 bg-white/10 mx-1 shrink-0" />
            )}

            {/* Sub-tag Tabs */}
            {subTags.map((tag: any) => {
                const isActive = filter.assetFilter === tag.label;
                return (
                    <button
                        key={tag.slug}
                        onClick={() => {
                            setFilter('assetFilter', tag.label);
                            setFilter('timeFilter', null);
                        }}
                        className={cn(
                            "px-4 py-2 rounded-full text-[13px] font-bold transition-all whitespace-nowrap border shrink-0 flex items-center gap-2 group",
                            isActive
                                ? "bg-surge-purple text-white border-surge-purple shadow-lg shadow-surge-purple/20"
                                : "bg-white/5 text-muted-foreground border-white/5 hover:bg-white/10 hover:text-foreground"
                        )}
                    >
                        {tag.image && (
                            <img
                                src={tag.image}
                                alt=""
                                className="w-4 h-4 rounded-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                            />
                        )}
                        <span>{tag.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
