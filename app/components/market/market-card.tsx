'use client';

import { useMemo, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';
import { Market } from '~/types';
import { motion } from 'framer-motion';
import { useSparklineQuery } from '~/hooks/queries/history';
import { formatNumber, cn, formatDate, truncateMiddle } from '~/utils/utils';
import { TrendingUp, TrendingDown, Clock, Activity, BarChart3 } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, YAxis } from 'recharts';
import { getMarketDisplayTitle, isRecurringMarket, getMarketOutcomeLabels } from '~/utils/market-utils';

function formatProbability(p: number) {
    if (p > 0 && p < 0.01) return '<1%';
    return `${Math.round(p * 100)}%`;
}

function ProbabilityRing({ probability, isUp }: { probability: number, isUp: boolean }) {
    const r = 24;
    const stroke = 4;
    const circumference = r * 2 * Math.PI;
    const offset = circumference - (probability * circumference);
    const color = isUp ? "var(--color-surge-green)" : "var(--color-surge-red)";

    return (
        <div className="relative flex items-center justify-center w-[64px] h-[64px]">
            <svg className="transform -rotate-90 w-16 h-16">
                <circle
                    className="text-white/5"
                    strokeWidth={stroke}
                    stroke="currentColor"
                    fill="transparent"
                    r={r}
                    cx="32"
                    cy="32"
                />
                <circle
                    stroke={color}
                    strokeWidth={stroke}
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    strokeLinecap="round"
                    fill="transparent"
                    r={r}
                    cx="32"
                    cy="32"
                    className="shadow-lg"
                />
            </svg>
            <div className="absolute flex flex-col items-center justify-center">
                <span className="text-[15px] font-black text-foreground leading-none">
                    {Math.round(probability * 100)}%
                </span>
                <span className={cn(
                    "text-[8px] font-black uppercase tracking-widest leading-none mt-1",
                    isUp ? "text-surge-green" : "text-surge-red"
                )}>
                    {isUp ? "UP" : "DOWN"}
                </span>
            </div>
        </div>
    );
}

function PriceChange({ value, className }: { value?: number, className?: string }) {
    if (value === undefined) return null;
    const formattedValue = Math.round(value * 10) / 10;
    if (formattedValue === 0) return null;
    const isPositive = value > 0;

    return (
        <div className={cn(
            "flex items-center gap-0.5 font-bold whitespace-nowrap",
            isPositive ? "text-surge-green" : "text-surge-red",
            className
        )}>
            {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            <span>{isPositive ? '+' : ''}{formattedValue}%</span>
        </div>
    );
}

function MarketSparkline({ tokenId }: { tokenId?: string }) {
    const { data: history, isLoading } = useSparklineQuery({
        variables: tokenId || '',
        enabled: !!tokenId,
    });

    const sparklineData = history;

    if (isLoading) {
        return (
            <div className="w-24 h-12 flex items-center justify-center">
                <div className="w-20 h-8 rounded-lg bg-white/5 animate-pulse" />
            </div>
        );
    }

    if (!sparklineData || sparklineData.length === 0) {
        return <div className="w-24 h-12" />;
    }

    const data = sparklineData.map((val: number, i: number) => ({ value: val, index: i }));
    const isPositive = sparklineData[sparklineData.length - 1] >= sparklineData[0];
    const color = isPositive ? "var(--color-surge-green)" : "var(--color-surge-red)";
    const gradientId = `sparkGradient-${tokenId || Math.random().toString(36).substr(2, 9)}`;

    return (
        <div className="w-24 h-12">
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                            <stop offset="100%" stopColor={color} stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <Area
                        type="monotone"
                        dataKey="value"
                        stroke={color}
                        strokeWidth={2}
                        fill={`url(#${gradientId})`}
                        isAnimationActive={false}
                        dot={false}
                        baseLine={0}
                    />
                    <YAxis domain={[0, 1]} hide />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}

interface MarketCardProps {
    market: Market;
    enableLiveUpdates?: boolean;
}

export function MarketCard({ market, enableLiveUpdates = true }: MarketCardProps) {
    const navigate = useNavigate();
    const livePrices = useRealTimePrices(enableLiveUpdates ? market.clobTokenIds || [] : []);

    // Only re-derive outcomes when a price *actually changes at 1% display
    // granularity*. Without this, any sub-cent tick from the CLOB feed would
    // churn the derived arrays and the sorted topOutcome identity, causing
    // visible flicker across the whole card even when nothing on screen
    // should change.
    const outcomesWithPrices = useMemo(() => {
        return market.outcomes.map((o) => {
            const livePrice = o.clobTokenId ? livePrices[o.clobTokenId] : null;
            return livePrice !== null && livePrice !== undefined ? { ...o, price: livePrice } : o;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        market.outcomes,
        // quantised to 1% — anything finer doesn't move the UI
        market.outcomes
            .map((o) => (o.clobTokenId ? Math.round(((livePrices[o.clobTokenId] ?? o.price) || 0) * 100) : 0))
            .join('|'),
    ]);

    const isDirectional = isRecurringMarket(market);
    const isMultiChoice = !isDirectional && market.outcomes.length > 2;
    const isComparison = !isDirectional && !isMultiChoice && market.outcomes.length === 2 && !market.outcomes.some(o => ['yes', 'no'].includes(o.name.toLowerCase()));
    const isProbability = !isDirectional && !isMultiChoice && !isComparison;

    const isBinary = outcomesWithPrices.length === 2 && outcomesWithPrices.some(o => o.name === 'Yes');
    const upOutcome = isDirectional ? outcomesWithPrices.find(o => o.name.toLowerCase() === 'up') : null;

    // Hysteresis for the "top" outcome on near-50/50 markets — stick with the
    // previous leader until the new leader is at least 2% clear. Prevents
    // A/B flipping every tick when two outcomes hover around the same price.
    const stickyTopIdRef = useRef<string | null>(null);
    const topOutcome = useMemo(() => {
        if (isBinary) return outcomesWithPrices.find(o => o.name === 'Yes') || outcomesWithPrices[0];
        const sorted = [...outcomesWithPrices].sort((a, b) => (b.price || 0) - (a.price || 0));
        const leader = sorted[0];
        const runnerUp = sorted[1];
        const previousId = stickyTopIdRef.current;
        const previous = previousId
            ? outcomesWithPrices.find((o) => o.id === previousId)
            : undefined;
        if (
            previous &&
            leader &&
            previous.id !== leader.id &&
            Math.abs((leader.price || 0) - (previous.price || 0)) < 0.02
        ) {
            return previous;
        }
        if (
            leader &&
            runnerUp &&
            Math.abs((leader.price || 0) - (runnerUp.price || 0)) < 0.02 &&
            previous &&
            (previous.id === leader.id || previous.id === runnerUp.id)
        ) {
            stickyTopIdRef.current = previous.id;
            return previous;
        }
        stickyTopIdRef.current = leader?.id ?? null;
        return leader;
    }, [outcomesWithPrices, isBinary]);

    const probability = isDirectional ? (upOutcome?.price || 0) : (topOutcome?.price || 0.5);
    const outcomeLabels = useMemo(() => getMarketOutcomeLabels(market), [market]);

    const { main: displayTitle, sub: displaySub } = getMarketDisplayTitle(market);

    return (
        <motion.div
            whileHover={{ y: -4, scale: 1.01 }}
            className="h-full group cursor-pointer"
            onClick={() => navigate(`/event/${market.slug || market.id}`)}
        >
            <div className="h-full min-h-[300px] flex flex-col bg-[#16171d] border border-border/40 hover:border-surge-purple/40 rounded-3xl overflow-hidden transition-all duration-300 relative shadow-xl">

                {/* Header */}
                <div className="p-5 flex gap-4 items-start">
                    {market.image ? (
                        <img src={market.image} alt="" className="w-10 h-10 rounded-xl object-cover bg-white/5 shadow-md" />
                    ) : (
                        <div className="w-10 h-10 rounded-xl bg-surge-purple/10 flex items-center justify-center shadow-inner">
                            <BarChart3 className="w-5 h-5 text-surge-purple" />
                        </div>
                    )}
                    <div className="flex-1 min-w-0">
                        <h3 className="text-[15px] leading-snug line-clamp-2 text-foreground group-hover:text-white transition-colors font-bold">
                            {displayTitle}
                        </h3>
                        <span className="text-[11px] text-muted-foreground font-medium uppercase tracking-wider mt-1 block">
                            {displaySub || market.category || "General"}
                        </span>
                    </div>

                    {isDirectional && (
                        <ProbabilityRing probability={probability} isUp={probability >= 0.5} />
                    )}
                </div>

                {/* Content Variants */}
                <div className="px-5 pb-4 flex-1">
                    {isDirectional && (
                        <div className="mt-2">
                            <div className="flex items-center gap-2 mb-4">
                                <span className="bg-surge-green/10 text-surge-green text-[9px] font-black px-1.5 py-0.5 rounded-sm flex items-center gap-1 uppercase tracking-widest">
                                    <div className="w-1 h-1 rounded-full bg-surge-green animate-pulse" /> Live
                                </span>
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const upId = outcomesWithPrices.find(o => o.name.toLowerCase() === 'up')?.id;
                                        navigate(`/event/${market.slug || market.id}?outcomeId=${upId}&side=YES`);
                                    }}
                                    className="flex-1 h-11 rounded-xl bg-surge-green/10 border border-surge-green/20 text-surge-green font-black flex items-center justify-center gap-2 hover:bg-surge-green/20 transition-all uppercase tracking-tighter"
                                >
                                    <TrendingUp className="w-4 h-4" /> {outcomeLabels['YES']}
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const downId = outcomesWithPrices.find(o => o.name.toLowerCase() === 'down')?.id;
                                        navigate(`/event/${market.slug || market.id}?outcomeId=${downId}&side=NO`);
                                    }}
                                    className="flex-1 h-11 rounded-xl bg-surge-red/10 border border-surge-red/20 text-surge-red font-black flex items-center justify-center gap-2 hover:bg-surge-red/20 transition-all uppercase tracking-tighter"
                                >
                                    <TrendingDown className="w-4 h-4" /> {outcomeLabels['NO']}
                                </button>
                            </div>
                        </div>
                    )}

                    {isMultiChoice && (
                        <div className="space-y-2 mt-2">
                            {[...outcomesWithPrices]
                                .sort((a, b) => (b.price || 0) - (a.price || 0))
                                .slice(0, 4)
                                .map((outcome) => (
                                    <div key={outcome.id}>
                                        <div className="flex justify-between items-center text-[12px] font-bold mb-1 px-1 gap-2">
                                            <span className="text-foreground/80 truncate min-w-0 flex-1">{truncateMiddle(outcome.name || 'Outcome', 18, 12)}</span>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="text-foreground font-black whitespace-nowrap">{formatProbability(outcome.price || 0)}</span>
                                                <PriceChange value={outcome.percentChange} className="text-[10px]" />
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        navigate(`/event/${market.slug || market.id}?outcomeId=${outcome.id}&side=YES`);
                                                    }}
                                                    className="bg-surge-green/10 text-surge-green px-2 py-0.5 rounded text-[10px] font-black border border-surge-green/10 hover:bg-surge-green/20"
                                                >
                                                    {outcomeLabels['YES']}
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        navigate(`/event/${market.slug || market.id}?outcomeId=${outcome.id}&side=NO`);
                                                    }}
                                                    className="bg-surge-red/10 text-surge-red px-2 py-0.5 rounded text-[10px] font-black border border-surge-red/10 hover:bg-surge-red/20"
                                                >
                                                    {outcomeLabels['NO']}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-gradient-to-r from-surge-purple to-surge-blue rounded-full transition-all duration-500"
                                                style={{ width: `${(outcome.price || 0) * 100}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                        </div>
                    )}

                    {isProbability && (
                        <div className="mt-2">
                            <div className="flex items-end justify-between mb-4">
                                <div className="flex flex-col">
                                    <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-1">Probability</span>
                                    <div className="flex items-center gap-2">
                                        <span className="text-3xl font-black text-foreground">{formatProbability(probability)}</span>
                                        <PriceChange value={market.percentChange} className="text-xs" />
                                    </div>
                                </div>
                                <MarketSparkline
                                    tokenId={topOutcome?.clobTokenId}
                                />
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(`/event/${market.slug || market.id}?outcomeId=${topOutcome?.id}&side=YES`);
                                    }}
                                    className="flex-1 h-11 rounded-xl bg-surge-green/10 border border-surge-green/20 text-surge-green font-black flex items-center justify-center hover:bg-surge-green/20 transition-all uppercase tracking-widest"
                                >
                                    {outcomeLabels['YES']}
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(`/event/${market.slug || market.id}?outcomeId=${topOutcome?.id}&side=NO`);
                                    }}
                                    className="flex-1 h-11 rounded-xl bg-surge-red/10 border border-surge-red/20 text-surge-red font-black flex items-center justify-center hover:bg-surge-red/20 transition-all uppercase tracking-widest"
                                >
                                    {outcomeLabels['NO']}
                                </button>
                            </div>
                        </div>
                    )}

                    {isComparison && (
                        <div className="mt-2 space-y-4">
                            <div className="space-y-4">
                                {outcomesWithPrices.map((o, i) => (
                                    <div key={o.id} className="space-y-2">
                                        <div className="flex justify-between items-center px-1">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className={cn("w-2 h-2 rounded-full shrink-0", i === 0 ? "bg-surge-purple" : "bg-surge-gold")} />
                                                <span className="text-[13px] font-bold truncate">{truncateMiddle(o.name, 20, 10)}</span>
                                            </div>
                                            <span className="text-[13px] font-black">{Math.round((o.price || 0) * 100)}%</span>
                                        </div>
                                    </div>
                                ))}
                                <div className="h-2 w-full bg-white/5 rounded-full flex overflow-hidden">
                                    <div className="h-full bg-surge-purple transition-all duration-500" style={{ width: `${(outcomesWithPrices[0]?.price || 0.5) * 100}%` }} />
                                    <div className="h-full bg-surge-gold transition-all duration-500" style={{ width: `${(outcomesWithPrices[1]?.price || 0.5) * 100}%` }} />
                                </div>
                            </div>
                            <div className="flex gap-3">
                                {outcomesWithPrices.map((o, i) => (
                                    <button
                                        key={o.id}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            navigate(`/event/${market.slug || market.id}?outcomeId=${o.id}&side=YES`);
                                        }}
                                        className={cn(
                                            "flex-1 h-11 rounded-xl border font-black text-[11px] uppercase tracking-tighter transition-all",
                                            i === 0 ? "bg-surge-purple/5 border-surge-purple/30 text-surge-purple hover:bg-surge-purple/10" : "bg-surge-gold/5 border-surge-gold/30 text-surge-gold hover:bg-surge-gold/10"
                                        )}
                                    >
                                        {o.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-4 mt-auto border-t border-white/5 bg-white/[0.02] flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground group/stat">
                            <Activity className="w-3.5 h-3.5 text-surge-purple" />
                            <span>${formatNumber(market.volume)} VOL.</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground group-hover:text-foreground transition-colors">
                        <Clock className="w-3.5 h-3.5" />
                        <span className="text-[11px] font-bold tracking-tight uppercase">{formatDate(market.endDate, true)}</span>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
