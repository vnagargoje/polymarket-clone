import React, { useMemo } from 'react';
import { cn, formatCurrency } from '~/utils/utils';

interface PositionRow {
    name: string;
    initials: string;
    avgPrice: number;
    pnl: number;
    pnlPercent: number;
    size: number;
}

function PositionSkeleton() {
    return (
        <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-2 py-2 animate-pulse">
                    <div className="w-8 h-8 rounded-full bg-white/5 shrink-0" />
                    <div className="flex-1 space-y-2">
                        <div className="w-24 h-3 bg-white/5 rounded" />
                        <div className="w-16 h-2 bg-white/5 rounded" />
                    </div>
                    <div className="w-16 h-3 bg-white/5 rounded shrink-0" />
                </div>
            ))}
        </div>
    );
}

function PositionsList({ positions, side, isLoading, outcomeLabels = { YES: 'YES', NO: 'NO' } }: { positions: PositionRow[]; side: 'yes' | 'no'; isLoading?: boolean, outcomeLabels?: { YES: string, NO: string } }) {
    const isYes = side === 'yes';
    const accent = isYes ? '#22C55E' : '#EF4444';
    const label = isYes ? `${outcomeLabels['YES']} POSITIONS` : `${outcomeLabels['NO']} POSITIONS`;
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
                <span className="text-[10px] font-bold text-[#71717A] uppercase tracking-widest">P&L</span>
            </div>

            {/* List */}
            <div className="space-y-0 overflow-y-auto max-h-[460px] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#262d3f] [&::-webkit-scrollbar-track]:bg-transparent">
                {isLoading ? (
                    <PositionSkeleton />
                ) : positions.length === 0 ? (
                    <div className="py-20 text-center text-[#71717A] text-[13px] border border-dashed border-white/5 rounded-xl">
                        No positions yet
                    </div>
                ) : positions.map((p, i) => (
                    <div
                        key={i}
                        className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-2 py-3 hover:bg-white/[0.02] rounded-xl transition-all group"
                    >
                        {/* Avatar */}
                        <div className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0 border", avatarBg, avatarText, avatarBorder)}>
                            <span className="text-[11px] font-black">{p.initials}</span>
                        </div>

                        {/* Trader Info */}
                        <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[#F4F4F5] group-hover:text-white transition-colors truncate leading-tight">
                                {p.name}
                            </div>
                            <div className="text-[11px] font-medium text-[#71717A] mt-0.5">
                                avg <span className="text-[#a1a1aa]">${p.avgPrice.toFixed(2)}</span>
                            </div>
                        </div>

                        {/* P&L */}
                        <div className="text-right shrink-0">
                            <div className={cn(
                                "text-[14px] font-bold tabular-nums",
                                p.pnl >= 0 ? "text-[#22C55E]" : "text-[#EF4444]"
                            )}>
                                {p.pnl >= 0 ? '+' : ''}{formatCurrency(p.pnl)}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function MarketPositions({ positionsData, isLoading, outcomeLabels }: {
    positionsData?: { yes: any[]; no: any[] };
    isLoading?: boolean;
    outcomeLabels?: { YES: string, NO: string };
}) {
    const { yes, no } = useMemo(() => ({
        yes: positionsData?.yes ?? [],
        no: positionsData?.no ?? [],
    }), [positionsData]);

    return (
        <div className="flex flex-col md:flex-row gap-4">
            <PositionsList positions={yes} side="yes" isLoading={isLoading} outcomeLabels={outcomeLabels} />
            <PositionsList positions={no} side="no" isLoading={isLoading} outcomeLabels={outcomeLabels} />
        </div>
    );
}
