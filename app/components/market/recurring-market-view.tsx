'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link } from 'react-router';
import { format, addMinutes, subMinutes } from 'date-fns';
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown } from 'lucide-react';
import { Card } from '~/components/ui/card';
import { cn, formatET } from '~/utils/utils';
import { PriceChart } from './price-chart';
import { OrderBook } from './order-book';
import type { Market } from '~/types';
import type { MarketAssetInfo } from '~/utils/asset-utils';
import type { OHLCPoint } from '~/services/api/prices';
import type { CryptoPriceData, PriceHistoryPoint } from '~/services/api/prices';
import { getMarketOutcomeLabels } from '~/utils/market-utils';

interface RecurringMarketViewProps {
    market: Market;
    cryptoPrice?: CryptoPriceData;
    priceHistory?: PriceHistoryPoint[];
    liveWsPrice?: number | null;
    isPriceLoading: boolean;
    assetInfo: MarketAssetInfo | null;
    activeOutcome: any;
    orderBookSide: 'YES' | 'NO';
    onOrderBookSideChange: (side: 'YES' | 'NO') => void;
    recurringTitle?: string;
    windowStartMs?: number;
    windowEndMs?: number;
    slotNavItems?: Array<{ id: string; label: string; isActive: boolean; isPast: boolean }>;
    onSelectSlot?: (marketId: string) => void;
    onGoPrevSlot?: () => void;
    onGoNextSlot?: () => void;
    hasPrevSlot?: boolean;
    hasNextSlot?: boolean;
    liveMarketHref?: string | null;
    showGoToLiveMarket?: boolean;
}

export function RecurringMarketView({
    market,
    cryptoPrice,
    priceHistory,
    liveWsPrice,
    isPriceLoading,
    assetInfo,
    activeOutcome,
    orderBookSide,
    onOrderBookSideChange,
    recurringTitle,
    windowStartMs,
    windowEndMs,
    slotNavItems,
    onSelectSlot,
    onGoPrevSlot,
    onGoNextSlot,
    hasPrevSlot = false,
    hasNextSlot = false,
    liveMarketHref,
    showGoToLiveMarket = false,
}: RecurringMarketViewProps) {
    const outcomeLabels = useMemo(() => getMarketOutcomeLabels(market), [market]);

    // Parse window duration from title time range (e.g. "5:30AM-5:35AM") then fallback to "N Minutes"
    const windowMinutes = useMemo(() => {
        const timeMatch = market.title.match(/(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i);
        if (timeMatch) {
            function toMinutes(time: string, ampm: string) {
                const [h, m] = time.split(':').map(Number);
                let hours = h;
                if (ampm.toUpperCase() === 'PM' && h !== 12) hours += 12;
                if (ampm.toUpperCase() === 'AM' && h === 12) hours = 0;
                return hours * 60 + m;
            }
            const s = toMinutes(timeMatch[1], timeMatch[2]);
            let e = toMinutes(timeMatch[3], timeMatch[4]);
            if (e <= s) e += 24 * 60;
            return e - s;
        }
        const match = market.title.match(/(\d+)\s*[Mm]in/i);
        return match ? parseInt(match[1]) : 5;
    }, [market.title]);

    // Countdown timer
    const [countdown, setCountdown] = useState({ hours: 0, mins: 0, secs: 0 });
    useEffect(() => {
        const endTime = windowEndMs ?? new Date(market.endDate).getTime();
        const tick = () => {
            const diff = Math.max(0, endTime - Date.now());
            const totalSecs = Math.floor(diff / 1000);
            setCountdown({ hours: Math.floor(totalSecs / 3600), mins: Math.floor((totalSecs % 3600) / 60), secs: totalSecs % 60 });
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [market.endDate, windowEndMs]);

    // Time slot navigator — ±2 windows around the current slot
    const timeSlots = useMemo(() => {
        if (slotNavItems && slotNavItems.length > 0) return slotNavItems;
        const endTime = new Date(market.endDate);
        return Array.from({ length: 5 }, (_, i) => {
            const offset = (i - 2) * windowMinutes;
            const slotEnd = addMinutes(endTime, offset);
            const slotStart = subMinutes(slotEnd, windowMinutes);
            return {
                id: `${i}`,
                label: format(slotStart, 'h:mm a'),
                isActive: i === 2,
                isPast: i < 2,
            };
        });
    }, [market.endDate, slotNavItems, windowMinutes]);

    // Price To Beat = openPrice from Polymarket oracle (Chainlink) — authoritative
    // Current Price = Binance WebSocket (instant) → Polymarket closePrice (fallback)
    const priceToBeat = cryptoPrice?.openPrice ?? null;
    const liveCurrentPrice = liveWsPrice ?? cryptoPrice?.closePrice ?? null;

    // Phase 1 stability: the displayed current price / direction / delta update
    // on a 250ms cadence so the number stops flickering when Binance emits
    // dozens of trades per second. The raw `liveCurrentPrice` keeps feeding
    // the chart-tick buffer at full cadence (see below). This matches
    // Polymarket's own UI rhythm.
    const CHART_FLUSH_MS = 250;
    const liveCurrentPriceRef = useRef<number | null>(liveCurrentPrice);
    liveCurrentPriceRef.current = liveCurrentPrice;
    const [currentPrice, setCurrentPrice] = useState<number | null>(liveCurrentPrice);
    useEffect(() => {
        // Seed immediately from the first non-null value, then throttle updates.
        setCurrentPrice((prev) => (prev === null ? liveCurrentPriceRef.current : prev));
        const id = setInterval(() => {
            const next = liveCurrentPriceRef.current;
            setCurrentPrice((prev) => (prev === next ? prev : next));
        }, CHART_FLUSH_MS);
        return () => clearInterval(id);
    }, []);

    const priceIsUp =
        currentPrice !== null && priceToBeat !== null && currentPrice > priceToBeat;
    const priceDelta =
        currentPrice !== null && priceToBeat !== null
            ? currentPrice - priceToBeat
            : null;

    // ── Live WS tick buffer ────────────────────────────────────────────────
    // Accumulate WebSocket ticks over time so the chart shows dense
    // intra-minute motion (like Polymarket), not just historical minutely data.
    //
    // Phase 1 stability: ticks are pushed into a ref synchronously (cheap) and
    // the React state that drives the chart is only updated on a 250ms
    // interval. That caps chart re-renders at ~4fps regardless of how many
    // trades Binance sends, eliminating the price-number flicker while still
    // feeling smooth to the eye (Polymarket's own chart updates at similar
    // cadence). Reset whenever the window changes (new slot).
    const [wsTicks, setWsTicks] = useState<Array<{ time: number; price: number }>>([]);
    const wsTicksRef = useRef<Array<{ time: number; price: number }>>([]);
    const lastTickRef = useRef<{ time: number; price: number } | null>(null);
    const tickDirtyRef = useRef(false);

    // Reset buffer when the asset changes, but preserve across interval windows
    // for seamless continuity.
    useEffect(() => {
        wsTicksRef.current = [];
        lastTickRef.current = null;
        tickDirtyRef.current = false;
        setWsTicks([]);
    }, [assetInfo?.symbol]);

    // Ingest every live price into the ref (sync, no render).
    useEffect(() => {
        if (liveWsPrice === null || liveWsPrice === undefined) return;
        const nowSec = Math.floor(Date.now() / 1000);

        const last = lastTickRef.current;
        if (last && last.time === nowSec && last.price === liveWsPrice) return;

        // Allow streaming for future intervals (removed nowSec < startSec)
        const endSec = windowEndMs ? Math.floor(windowEndMs / 1000) : Infinity;
        if (nowSec > endSec) return;

        const tick = { time: nowSec, price: liveWsPrice };
        lastTickRef.current = tick;

        // If a tick already exists for this second, replace it (keep last price
        // per second). Otherwise append. Cap the buffer at 600 points.
        const buf = wsTicksRef.current;
        const tail = buf[buf.length - 1];
        if (tail && tail.time === nowSec) {
            tail.price = tick.price;
        } else {
            buf.push(tick);
            if (buf.length > 600) buf.splice(0, buf.length - 600);
        }
        tickDirtyRef.current = true;
    }, [liveWsPrice, windowStartMs, windowEndMs]);

    // Flush the ref buffer into React state at a fixed cadence.
    useEffect(() => {
        const id = setInterval(() => {
            if (!tickDirtyRef.current) return;
            tickDirtyRef.current = false;
            setWsTicks(wsTicksRef.current.slice());
        }, CHART_FLUSH_MS);
        return () => clearInterval(id);
    }, []);

    // Build final chart series: historical minutely points + buffered WS ticks.
    // WS ticks after the last historical point form the live tail.
    const chartData: OHLCPoint[] = useMemo(() => {
        const historyPoints: OHLCPoint[] = (priceHistory || []).map((p) => ({
            time: Math.floor(p.timestamp / 1000),
            open: p.value,
            high: p.value,
            low: p.value,
            close: p.value,
        }));

        if (wsTicks.length === 0) {
            // No WS data yet — fall back to history + single live point if available
            if (liveWsPrice !== null && liveWsPrice !== undefined) {
                const nowSec = Math.floor(Date.now() / 1000);
                
                // Fallback: If absolutely no history, create a synthetic past point
                // so the chart isn't empty/single-dot
                if (historyPoints.length === 0) {
                    historyPoints.push({
                        time: nowSec - 60,
                        open: liveWsPrice,
                        high: liveWsPrice,
                        low: liveWsPrice,
                        close: liveWsPrice,
                    });
                }
                
                historyPoints.push({
                    time: nowSec,
                    open: liveWsPrice,
                    high: liveWsPrice,
                    low: liveWsPrice,
                    close: liveWsPrice,
                });
            }
            return historyPoints;
        }

        // Only keep historical points older than our earliest WS tick to avoid
        // duplicate/overlapping x values (historical is minutely, WS is per-tick)
        const earliestWsTime = wsTicks[0].time;
        const filteredHistory = historyPoints.filter((h) => h.time < earliestWsTime);

        const wsPoints: OHLCPoint[] = wsTicks.map((t) => ({
            time: t.time,
            open: t.price,
            high: t.price,
            low: t.price,
            close: t.price,
        }));

        const combined = [...filteredHistory, ...wsPoints];
        
        // Fallback for empty history with very few live ticks (prevents single dot rendering)
        if (combined.length === 1) {
            const single = combined[0];
            return [
                { ...single, time: single.time - 60 },
                single
            ];
        }

        return combined;
    }, [priceHistory, wsTicks, liveWsPrice]);

    // Header time window label
    const windowLabel = useMemo(() => {
        try {
            const endTime = windowEndMs ? new Date(windowEndMs) : new Date(market.endDate);
            const startTime = windowStartMs ? new Date(windowStartMs) : subMinutes(endTime, windowMinutes);
            return `${formatET(startTime, 'date')}, ${formatET(startTime, 'time')}–${formatET(endTime, 'time')} ET`;
        } catch {
            return '';
        }
    }, [market.endDate, windowEndMs, windowMinutes, windowStartMs]);

    // Use current time vs window end as primary truth for expiration in recurring markets.
    // This ensures the "Go to live market" button appears immediately at 00:00:00.
    const isExpired = market.active === false || Date.now() >= (windowEndMs ?? new Date(market.endDate).getTime());
    const canNavigateSlots = Boolean(slotNavItems && slotNavItems.length > 0 && onSelectSlot);

    const orderBookRef = useRef<HTMLDivElement>(null);

    const fmtPrice = (p: number) =>
        p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    return (
        <>
            {/* Back navigation */}
            <Link
                to="/"
                className="flex items-center gap-2 text-[#616880] hover:text-white transition-colors text-[13px] font-bold w-fit group"
            >
                <ChevronLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" />
                <span>Back to Polls</span>
            </Link>

            {/* ── Compact Market Header ─────────────────────────────────── */}
            <div className="bg-[#161a24] border border-white/5 rounded-2xl p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                        {market.image && (
                            <img
                                src={market.image}
                                alt={assetInfo?.label ?? market.title}
                                className="w-12 h-12 rounded-xl object-cover border border-white/10 flex-shrink-0"
                            />
                        )}
                        <div className="min-w-0">
                            <h1 className="text-[20px] font-black text-white tracking-tight leading-tight">
                                {recurringTitle || market.title}
                            </h1>
                            <p className="text-[13px] text-[#616880] font-medium mt-0.5">{windowLabel}</p>
                        </div>
                    </div>

                    {/* LIVE badge / Go to live market */}
                    {isExpired && showGoToLiveMarket && liveMarketHref ? (
                        <Link
                            to={liveMarketHref}
                            className="flex items-center gap-2 px-4 py-2 bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-full flex-shrink-0 hover:bg-[#ef4444]/15 transition-colors group/live"
                        >
                            <span className="w-2 h-2 rounded-full bg-[#ef4444] block" />
                            <span className="text-[12px] font-bold text-[#ef4444] group-hover/live:text-white transition-colors">
                                Go to live market
                            </span>
                            <ChevronRight size={14} className="text-[#ef4444] group-hover/live:text-white transition-colors" />
                        </Link>
                    ) : !isExpired ? (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#22c55e]/10 border border-[#22c55e]/20 rounded-full flex-shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse block" />
                            <span className="text-[11px] font-black uppercase tracking-widest text-[#22c55e]">
                                Live
                            </span>
                        </div>
                    ) : (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f0a500]/10 border border-[#f0a500]/20 rounded-full flex-shrink-0">
                            <span className="text-[11px] font-black uppercase tracking-widest text-[#f0a500]">
                                Ended
                            </span>
                        </div>
                    )}
                </div>

                {/* ── Price Band ───────────────────────────────────────── */}
                <div className="mt-5 grid grid-cols-3 gap-3">
                    {/* Price To Beat */}
                    <div className="bg-[#0e1116] border border-white/[0.06] rounded-xl p-4">
                        <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#616880] mb-2">
                            Price To Beat
                        </div>
                        <div className="text-[22px] font-black text-white tracking-tight tabular-nums">
                            {priceToBeat !== null ? `$${fmtPrice(priceToBeat)}` : '—'}
                        </div>
                    </div>

                    {/* Current Price */}
                    <div
                        className={cn(
                            'bg-[#0e1116] border rounded-xl p-4 transition-colors',
                            currentPrice !== null
                                ? priceIsUp
                                    ? 'border-[#22c55e]/25'
                                    : 'border-[#ef4444]/25'
                                : 'border-white/[0.06]',
                        )}
                    >
                        <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#616880] mb-2 flex items-center gap-2">
                            {isExpired ? 'Final Price' : 'Current Price'}
                            {isExpired && priceDelta !== null && (
                                <span className={cn(
                                    'text-[10px] font-bold normal-case tracking-normal flex items-center gap-0.5',
                                    priceIsUp ? 'text-[#22c55e]' : 'text-[#ef4444]',
                                )}>
                                    {priceIsUp ? '▲' : '▼'} ${Math.abs(priceDelta).toFixed(2)}
                                </span>
                            )}
                        </div>
                        <div
                            className={cn(
                                'text-[22px] font-black tracking-tight tabular-nums flex items-baseline gap-2',
                                currentPrice !== null
                                    ? priceIsUp
                                        ? 'text-[#22c55e]'
                                        : 'text-[#ef4444]'
                                    : 'text-white',
                            )}
                        >
                            {currentPrice !== null ? `$${fmtPrice(currentPrice)}` : '—'}
                            {priceDelta !== null && (
                                <span className="text-[12px] font-bold flex items-center gap-0.5">
                                    {priceIsUp ? (
                                        <TrendingUp size={13} />
                                    ) : (
                                        <TrendingDown size={13} />
                                    )}
                                    {Math.abs(priceDelta).toFixed(2)}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Countdown */}
                    <div className="bg-[#0e1116] border border-white/[0.06] rounded-xl p-4">
                        <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#616880] mb-2">
                            {isExpired ? 'Resolved' : 'Time Left'}
                        </div>
                        <div
                            className={cn(
                                'text-[22px] font-black tracking-tight tabular-nums',
                                isExpired ? 'text-[#f0a500]' : 'text-white',
                            )}
                        >
                            {isExpired
                                ? 'Done'
                                : `${String(countdown.hours).padStart(2, '0')} : ${String(countdown.mins).padStart(2, '0')} : ${String(countdown.secs).padStart(2, '0')}`}
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Asset Price Chart ─────────────────────────────────────── */}
            <div className="bg-[#161a24] border border-white/5 rounded-2xl p-5 shadow-2xl">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-[13px] font-black uppercase tracking-[0.15em] text-[#616880]">
                        {assetInfo?.label ?? 'Asset'} Price
                    </h3>
                    <span className="text-[11px] font-bold text-[#616880]">1m • live</span>
                </div>
                <div className="h-[240px] w-full">
                    {isPriceLoading ? (
                        <div className="flex items-center justify-center h-full text-[#616880] animate-pulse gap-3">
                            <TrendingUp className="w-5 h-5" />
                            <span className="text-[13px]">Loading price data…</span>
                        </div>
                    ) : chartData.length > 0 ? (
                        <PriceChart
                            data={chartData}
                            isCandlestick={false}
                            assetLabel={assetInfo?.label}
                            targetPrice={priceToBeat ?? undefined}
                            color="#f0a500"
                        />
                    ) : (
                        <div className="flex items-center justify-center h-full text-[#616880] gap-3">
                            <TrendingUp className="w-5 h-5 opacity-30" />
                            <span className="text-[13px]">No price data available</span>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Time Slot Navigator ───────────────────────────────────── */}
            <TimeSlotNavigator
                timeSlots={timeSlots}
                canNavigateSlots={canNavigateSlots}
                onSelectSlot={onSelectSlot}
            />

            {/* ── Order Book (Trade Up / Trade Down) ───────────────────── */}
            <Card ref={orderBookRef} className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
                <div className="px-6 py-4 border-b border-white/[0.03] flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#B0B8CC] flex items-center gap-2">
                        Order Book
                        <span className="text-[11px] font-bold text-[#616880]">
                            ${(market.volume || 0).toLocaleString()} Vol.
                        </span>
                    </h3>
                    <div className="flex bg-[#0e1116] p-1 rounded-xl border border-[#2a2e33]/80 shadow-inner">
                        <button
                            onClick={() => onOrderBookSideChange('YES')}
                            className={cn(
                                'text-[11px] font-black px-4 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border',
                                orderBookSide === 'YES'
                                    ? 'bg-[#061a11] text-[#22c55e] border-[#22c55e]/20 shadow-[0_0_15px_rgba(34,197,94,0.1)]'
                                    : 'text-muted-foreground/30 hover:text-foreground/60 border-transparent',
                            )}
                        >
                            Trade {outcomeLabels['YES'].charAt(0) + outcomeLabels['YES'].slice(1).toLowerCase()}
                        </button>
                        <button
                            onClick={() => onOrderBookSideChange('NO')}
                            className={cn(
                                'text-[11px] font-black px-4 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border',
                                orderBookSide === 'NO'
                                    ? 'bg-[#1a0606] text-[#ef4444] border-[#ef4444]/20 shadow-[0_0_15px_rgba(239,68,68,0.1)]'
                                    : 'text-muted-foreground/30 hover:text-foreground/60 border-transparent',
                            )}
                        >
                            Trade {outcomeLabels['NO'].charAt(0) + outcomeLabels['NO'].slice(1).toLowerCase()}
                        </button>
                    </div>
                </div>
                <div className="p-0">
                    {activeOutcome?.clobTokenId ? (
                        <OrderBook tokenId={activeOutcome.clobTokenId} side={orderBookSide} isRecurring={true} />
                    ) : (
                        <div className="p-8 text-center text-muted-foreground/40 italic text-[13px]">
                            No order book available for this market
                        </div>
                    )}
                </div>
            </Card>

            {/* ── Mobile Sticky Buy Up / Buy Down Footer ─────────────── */}
            {!isExpired && (
                <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden bg-[#0e1116]/95 backdrop-blur-xl border-t border-white/[0.06] px-4 py-3 flex gap-3 safe-area-pb">
                    <button
                        onClick={() => {
                            onOrderBookSideChange('YES');
                            orderBookRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                        className="flex-1 h-[48px] rounded-xl bg-[#22c55e]/15 border border-[#22c55e]/30 text-[#22c55e] text-[14px] font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.97] transition-all"
                    >
                        <TrendingUp size={16} />
                        Buy {outcomeLabels['YES'].charAt(0) + outcomeLabels['YES'].slice(1).toLowerCase()}
                    </button>
                    <button
                        onClick={() => {
                            onOrderBookSideChange('NO');
                            orderBookRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                        className="flex-1 h-[48px] rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/30 text-[#ef4444] text-[14px] font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.97] transition-all"
                    >
                        <TrendingDown size={16} />
                        Buy {outcomeLabels['NO'].charAt(0) + outcomeLabels['NO'].slice(1).toLowerCase()}
                    </button>
                </div>
            )}
        </>
    );
}

/** Horizontally scrollable slot navigator — auto-scrolls to the active slot. */
function TimeSlotNavigator({
    timeSlots,
    canNavigateSlots,
    onSelectSlot,
}: {
    timeSlots: Array<{ id: string; label: string; isActive: boolean; isPast: boolean }>;
    canNavigateSlots: boolean;
    onSelectSlot?: (marketId: string) => void;
}) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const activeRef = useRef<HTMLButtonElement>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const updateArrows = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    // Auto-scroll to the active slot on mount and when active changes
    useEffect(() => {
        const el = activeRef.current;
        if (!el) return;
        // Smooth-scroll the active button to center of the container
        el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        // Update arrows after scroll completes
        const timer = setTimeout(updateArrows, 350);
        return () => clearTimeout(timer);
    }, [timeSlots, updateArrows]);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        updateArrows();
        el.addEventListener('scroll', updateArrows, { passive: true });
        return () => el.removeEventListener('scroll', updateArrows);
    }, [updateArrows]);

    const scroll = (direction: 'left' | 'right') => {
        const el = scrollRef.current;
        if (!el) return;
        const amount = el.clientWidth * 0.6;
        el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
    };

    if (timeSlots.length === 0) return null;

    return (
        <div className="bg-[#161a24] border border-white/5 rounded-2xl shadow-2xl relative group">
            {/* Left fade / arrow */}
            {canScrollLeft && (
                <button
                    onClick={() => scroll('left')}
                    className="absolute left-0 top-0 bottom-0 z-10 w-10 flex items-center justify-center bg-gradient-to-r from-[#161a24] via-[#161a24]/90 to-transparent rounded-l-2xl"
                >
                    <ChevronLeft size={16} className="text-[#616880] hover:text-white transition-colors" />
                </button>
            )}

            {/* Scrollable slot list */}
            <div
                ref={scrollRef}
                className="flex items-center gap-1 overflow-x-auto no-scrollbar px-4 py-3"
            >
                {timeSlots.map((slot, index) => (
                    <button
                        key={`${slot.id}-${slot.label}-${index}`}
                        ref={slot.isActive ? activeRef : undefined}
                        onClick={() => {
                            if (!canNavigateSlots) return;
                            onSelectSlot?.(slot.id);
                        }}
                        className={cn(
                            'flex-shrink-0 px-3.5 py-2 rounded-xl text-[12px] font-bold transition-all border',
                            slot.isActive
                                ? 'bg-[#f0a500]/10 border-[#f0a500]/30 text-[#f0a500] shadow-[0_0_12px_rgba(240,165,0,0.1)]'
                                : slot.isPast
                                    ? 'text-[#616880]/60 border-transparent hover:text-white hover:bg-white/5'
                                    : 'text-[#616880] border-transparent hover:text-white hover:bg-white/5',
                        )}
                    >
                        {slot.label}
                    </button>
                ))}
            </div>

            {/* Right fade / arrow */}
            {canScrollRight && (
                <button
                    onClick={() => scroll('right')}
                    className="absolute right-0 top-0 bottom-0 z-10 w-10 flex items-center justify-center bg-gradient-to-l from-[#161a24] via-[#161a24]/90 to-transparent rounded-r-2xl"
                >
                    <ChevronRight size={16} className="text-[#616880] hover:text-white transition-colors" />
                </button>
            )}
        </div>
    );
}
