import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn, formatCurrency, formatPercent } from '~/utils/utils';

interface PositionRow {
    outcome: string;
    shares: number;
    avgPrice: number;
    currentPrice: number;
    cashPnl?: number;
    invested?: number;
    currentValue?: number;
}

interface YourPositionsProps {
    positions: any[];
    optimisticPositions: Array<{ marketId: string; outcome: string; size: number; avgPrice: number }>;
    marketId: string;
    conditionId?: string;
    eventId?: string;
    yesPrice: number;
    noPrice: number;
    isConnected?: boolean;
    isLoading?: boolean;
    onSell?: (side: 'YES' | 'NO') => void;
    outcomeLabels?: { YES: string, NO: string };
}

function PnlBadge({ value, pct }: { value: number; pct: number }) {
    const isPos = value >= 0;
    const isZero = Math.abs(value) < 0.001;
    return (
        <div className="flex flex-col items-end gap-0.5">
            <span className={cn(
                "text-[13px] font-bold tracking-tight",
                isZero ? "text-[#71717A]" : isPos ? "text-[#22C55E]" : "text-[#EF4444]"
            )}>
                {isZero ? '—' : `${isPos ? '+' : ''}${formatCurrency(value)}`}
            </span>
            {!isZero && (
                <span className={cn(
                    "text-[10px] font-semibold",
                    isPos ? "text-[#22C55E]/70" : "text-[#EF4444]/70"
                )}>
                    {formatPercent(pct)}
                </span>
            )}
        </div>
    );
}

function SummaryCard({ label, value, pct, neutral }: { label: string; value: number; pct?: number; neutral?: boolean }) {
    const isPos = value >= 0;
    const showColor = !neutral && pct !== undefined;
    return (
        <div className="px-5 py-4 flex flex-col gap-1">
            <span className="text-[10px] font-semibold text-[#616880] uppercase tracking-widest">{label}</span>
            <motion.span
                key={value.toFixed(2)}
                initial={{ opacity: 0.6, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
                className={cn(
                    "text-[15px] font-bold tabular-nums tracking-tight",
                    showColor ? (isPos ? "text-[#22C55E]" : "text-[#EF4444]") : "text-white"
                )}
            >
                {showColor && isPos ? '+' : ''}{formatCurrency(value)}
            </motion.span>
            {pct !== undefined && (
                <span className={cn("text-[10px] font-semibold", isPos ? "text-[#22C55E]/70" : "text-[#EF4444]/70")}>
                    {formatPercent(pct)}
                </span>
            )}
        </div>
    );
}

export function YourPositions({
    positions,
    optimisticPositions,
    marketId,
    conditionId,
    eventId,
    yesPrice,
    noPrice,
    isConnected,
    isLoading,
    onSell,
    outcomeLabels = { YES: 'YES', NO: 'NO' },
}: YourPositionsProps) {
    const mergedPositions = useMemo((): PositionRow[] => {
        // Collect all valid identifiers for this market to ensure persistent lookup after refresh
        const validIds = new Set([
            String(marketId),
            conditionId ? String(conditionId).toLowerCase() : null,
            eventId ? String(eventId) : null
        ].filter(Boolean));

        const apiPos: PositionRow[] = (positions || [])
            .filter((p: any) => {
                const pMarketId = p.marketId ? String(p.marketId) : null;
                const pConditionId = p.conditionId ? String(p.conditionId).toLowerCase() : null;
                const pEventId = p.eventId ? String(p.eventId) : null;
                const pEventSlug = p.eventSlug ? String(p.eventSlug) : null;

                return (
                    (pMarketId && validIds.has(pMarketId)) ||
                    (pConditionId && validIds.has(pConditionId)) ||
                    (pEventId && validIds.has(pEventId)) ||
                    (pEventSlug && validIds.has(pEventSlug))
                );
            })
            .map((p: any) => {
                const outcome = (p.outcome || '').toUpperCase();
                const isYesSide = outcome === 'YES' || outcome === 'UP';
                // If it is from custom engine, it might already have invested/currentValue
                return {
                    outcome: isYesSide ? 'YES' : 'NO',
                    shares: parseFloat(p.size || p.shares || '0'),
                    avgPrice: parseFloat(p.avgPrice || '0'),
                    currentPrice: isYesSide ? yesPrice : noPrice,
                    cashPnl: parseFloat(p.cashPnl || p.pnl || '0'),
                    invested: p.invested,
                    currentValue: p.currentValue,
                };
            })
            .filter(p => p.shares > 0);

        const optPos: PositionRow[] = optimisticPositions
            .filter(p => validIds.has(String(p.marketId)))
            .map(p => {
                const outcome = p.outcome.toUpperCase();
                const isYesSide = outcome === 'YES' || outcome === 'UP';
                return {
                    outcome: isYesSide ? 'YES' : 'NO',
                    shares: p.size,
                    avgPrice: p.avgPrice,
                    currentPrice: isYesSide ? yesPrice : noPrice,
                    cashPnl: undefined,
                };
            });

        const merged = [...apiPos];
        for (const opt of optPos) {
            const idx = merged.findIndex(p => p.outcome === opt.outcome);
            if (idx >= 0) {
                // If there's already a position computed from the robust local/server trade database,
                // we preserve it as it has the exact filled prices and shares.
                // We only copy currentPrice if not already present.
                if (merged[idx].currentPrice === undefined || merged[idx].currentPrice === 0) {
                    merged[idx].currentPrice = opt.currentPrice;
                }
            } else {
                merged.push(opt);
            }
        }

        return merged.filter(p => p.shares > 0);
    }, [positions, optimisticPositions, marketId, conditionId, eventId, yesPrice, noPrice]);

    // Hidden when no positions and not loading
    if (mergedPositions.length === 0 && !isLoading) return null;

    if (isLoading && mergedPositions.length === 0) {
        return (
            <div className="bg-[#161a24] border border-white/[0.04] rounded-2xl overflow-hidden shadow-2xl p-6 flex flex-col items-center justify-center gap-3">
                <div className="w-5 h-5 border-2 border-surge-purple border-t-transparent rounded-full animate-spin" />
                <span className="text-[13px] font-bold text-muted-foreground/60">Loading your positions...</span>
            </div>
        );
    }

    const { totalInvested, totalCurrentValue, totalUnrealizedPnl } = (() => {
        let invested = 0, currentValue = 0;
        for (const p of mergedPositions) {
            invested += p.invested !== undefined ? p.invested : (p.shares * p.avgPrice);
            currentValue += p.currentValue !== undefined ? p.currentValue : (p.shares * p.currentPrice);
        }
        return { totalInvested: invested, totalCurrentValue: currentValue, totalUnrealizedPnl: currentValue - invested };
    })();

    const unrealizedPct = totalInvested > 0 ? ((totalUnrealizedPnl / totalInvested) * 100) : 0;

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-[#161a24] border border-white/[0.04] rounded-2xl overflow-hidden shadow-2xl"
        >
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/[0.04] flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E] animate-pulse" />
                    <h3 className="text-[15px] font-bold text-white tracking-tight">Your Positions</h3>
                </div>
                <span className="text-[11px] font-semibold text-[#616880]">
                    {mergedPositions.length} open
                </span>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-3 divide-x divide-white/[0.04] border-b border-white/[0.04]">
                <SummaryCard label="Invested" value={totalInvested} neutral />
                <SummaryCard label="Current Value" value={totalCurrentValue} neutral />
                <SummaryCard label="Unrealized P&L" value={totalUnrealizedPnl} pct={unrealizedPct} />
            </div>

            {/* Positions Table */}
            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="border-b border-white/[0.04] bg-[#0e1116]">
                            <th className="py-3 px-5 text-[10px] font-semibold text-[#616880] uppercase tracking-widest">Position</th>
                            <th className="py-3 px-4 text-[10px] font-semibold text-[#616880] uppercase tracking-widest text-right">Shares</th>
                            <th className="py-3 px-4 text-[10px] font-semibold text-[#616880] uppercase tracking-widest text-right">Avg Price</th>
                            <th className="py-3 px-4 text-[10px] font-semibold text-[#616880] uppercase tracking-widest text-right">Value</th>
                            <th className="py-3 px-5 text-[10px] font-semibold text-[#616880] uppercase tracking-widest text-right">P&amp;L</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.03]">
                        <AnimatePresence initial={false}>
                            {mergedPositions.map((pos) => {
                                const invested = pos.invested !== undefined ? pos.invested : (pos.shares * pos.avgPrice);
                                const currentVal = pos.currentValue !== undefined ? pos.currentValue : (pos.shares * pos.currentPrice);
                                // Always use live price-based P&L so the color (green/red) matches
                                // the current market movement. cashPnl from the API is a snapshot
                                // that can be stale and contradict the live price.
                                // Only fall back to cashPnl when the market is fully resolved
                                // (price settled to 0 or 1) and the live calc would be unreliable.
                                const isResolved = pos.currentPrice <= 0.01 || pos.currentPrice >= 0.99;
                                const pnl = (isResolved && pos.cashPnl !== undefined && pos.cashPnl !== 0)
                                    ? pos.cashPnl
                                    : (currentVal - invested);
                                const pct = invested > 0 ? (pnl / invested) * 100 : 0;
                                const isYes = pos.outcome === 'YES' || pos.outcome === 'UP';

                                return (
                                    <motion.tr
                                        key={pos.outcome}
                                        initial={{ opacity: 0, x: -4 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 4 }}
                                        transition={{ duration: 0.2 }}
                                        className="hover:bg-white/[0.01] transition-colors"
                                    >
                                        <td className="py-4 px-5">
                                            <div className="flex items-center gap-2.5">
                                                <span className={cn(
                                                    "inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black tracking-wider border",
                                                    isYes
                                                        ? "bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20"
                                                        : "bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20"
                                                )}>
                                                    {outcomeLabels[pos.outcome as 'YES' | 'NO'] || pos.outcome}
                                                </span>
                                                <span className="text-[11px] font-medium text-[#71717A]">Long</span>
                                            </div>
                                        </td>
                                        <td className="py-4 px-4 text-right">
                                            <span className="text-[13px] font-semibold text-[#E1E4E8] tabular-nums">
                                                {pos.shares.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                            </span>
                                        </td>
                                        <td className="py-4 px-4 text-right">
                                            <div className="flex flex-col items-end gap-0.5">
                                                <span className="text-[13px] font-semibold text-[#E1E4E8] tabular-nums">
                                                    {(pos.avgPrice * 100).toFixed(1)}¢
                                                </span>
                                                <span className={cn(
                                                    "text-[10px] font-semibold tabular-nums",
                                                    pos.currentPrice >= pos.avgPrice ? "text-[#22C55E]/70" : "text-[#EF4444]/70"
                                                )}>
                                                    {(pos.currentPrice * 100).toFixed(1)}¢ now
                                                </span>
                                            </div>
                                        </td>
                                        <td className="py-4 px-4 text-right">
                                            <div className="flex flex-col items-end gap-0.5">
                                                <span className="text-[13px] font-semibold text-[#E1E4E8] tabular-nums">
                                                    {formatCurrency(currentVal)}
                                                </span>
                                                <span className="text-[10px] font-medium text-[#71717A] tabular-nums">
                                                    {formatCurrency(invested)} cost
                                                </span>
                                            </div>
                                        </td>
                                        <td className="py-4 px-5 text-right">
                                            <PnlBadge value={pnl} pct={pct} />
                                        </td>
                                    </motion.tr>
                                );
                            })}
                        </AnimatePresence>
                    </tbody>
                </table>
            </div>

            {/* Sell shortcuts */}
            {onSell && (
                <div className="px-5 py-3 border-t border-white/[0.04] bg-[#0e1116] flex items-center justify-end gap-2">
                    {mergedPositions.map(p => (
                        <button
                            key={p.outcome}
                            onClick={() => onSell(p.outcome === 'YES' || p.outcome === 'UP' ? 'YES' : 'NO')}
                            className={cn(
                                "text-[11px] font-bold px-3 py-1.5 rounded-lg border transition-all",
                                p.outcome === 'YES'
                                    ? "bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20 hover:bg-[#22C55E]/20"
                                    : "bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20 hover:bg-[#EF4444]/20"
                            )}
                        >
                            Sell {outcomeLabels[p.outcome as 'YES' | 'NO'] || p.outcome}
                        </button>
                    ))}
                </div>
            )}
        </motion.div>
    );
}
