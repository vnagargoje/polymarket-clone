import React, { useMemo } from 'react';
import { cn } from '~/utils/utils';

interface HolderRow {
    rank: number;
    name: string;
    initials: string;
    shares: number;
}

function getInitials(name: string): string {
    if (!name) return '??';
    const parts = name.replace(/[^a-zA-Z0-9\s_]/g, '').split(/[\s_]+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
}

function HolderSkeleton() {
    return (
        <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-2 py-2 animate-pulse">
                    <div className="w-4 h-3 bg-white/5 rounded shrink-0" />
                    <div className="w-7 h-7 rounded-full bg-white/5 shrink-0" />
                    <div className="flex-1 h-3 bg-white/5 rounded" />
                    <div className="w-12 h-3 bg-white/5 rounded shrink-0" />
                </div>
            ))}
        </div>
    );
}

function HoldersList({ holders, side, isLoading, outcomeLabels = { YES: 'YES', NO: 'NO' } }: { holders: HolderRow[]; side: 'yes' | 'no'; isLoading?: boolean, outcomeLabels?: { YES: string, NO: string } }) {
    const isYes = side === 'yes';
    const accent = isYes ? '#22C55E' : '#EF4444';
    const label = isYes ? `${outcomeLabels['YES']} HOLDERS` : `${outcomeLabels['NO']} HOLDERS`;
    const avatarBg = isYes ? 'bg-[#22C55E]/10' : 'bg-[#EF4444]/10';
    const avatarText = isYes ? 'text-[#22C55E]' : 'text-[#EF4444]';
    const avatarBorder = isYes ? 'border-[#22C55E]/20' : 'border-[#EF4444]/20';

    return (
        <div className="flex-1 min-w-0">
            {/* Header Title */}
            <div className="flex items-center gap-2 mb-4 px-1">
                <span className="text-[11px] font-black tracking-widest uppercase" style={{ color: accent }}>{label}</span>
            </div>

            {/* Table Header Row */}
            <div className="grid grid-cols-[1fr_auto] px-2 py-2 border-b border-white/[0.04] mb-1">
                <span className="text-[10px] font-bold text-[#71717A] uppercase tracking-widest">Trader</span>
                <span className="text-[10px] font-bold text-[#71717A] uppercase tracking-widest">Shares</span>
            </div>

            {/* List */}
            <div className="space-y-0 overflow-y-auto max-h-[460px] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#262d3f] [&::-webkit-scrollbar-track]:bg-transparent">
                {isLoading ? (
                    <HolderSkeleton />
                ) : holders.length === 0 ? (
                    <div className="py-20 text-center text-[#71717A] text-[13px] border border-dashed border-white/5 rounded-xl">
                        No holders yet
                    </div>
                ) : holders.map((h) => (
                    <div
                        key={h.rank}
                        className="grid grid-cols-[auto_auto_1fr_auto] items-center gap-3 px-2 py-2.5 hover:bg-white/[0.02] rounded-xl transition-all group"
                    >
                        <span className="text-[11px] font-bold text-[#71717A] w-4 text-center shrink-0">#{h.rank}</span>
                        <div className={cn("w-7 h-7 rounded-full flex items-center justify-center shrink-0 border", avatarBg, avatarText, avatarBorder)}>
                            <span className="text-[10px] font-black">{h.initials}</span>
                        </div>
                        <span className="text-[13px] font-semibold text-[#c4c7cc] group-hover:text-[#F4F4F5] transition-colors truncate">{h.name}</span>
                        <span className="text-[13px] font-bold tabular-nums shrink-0" style={{ color: accent }}>{h.shares.toLocaleString()}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function MarketHolders({ holdersData, isLoading, outcomeLabels }: {
    holdersData?: { yes: any[]; no: any[] };
    isLoading?: boolean;
    outcomeLabels?: { YES: string, NO: string };
}) {
    const { yes, no } = useMemo(() => ({
        yes: holdersData?.yes ?? [],
        no: holdersData?.no ?? [],
    }), [holdersData]);

    return (
        <div className="flex gap-4">
            <HoldersList holders={yes} side="yes" isLoading={isLoading} outcomeLabels={outcomeLabels} />
            <HoldersList holders={no} side="no" isLoading={isLoading} outcomeLabels={outcomeLabels} />
        </div>
    );
}
