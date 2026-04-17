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

interface RecurringMarketViewProps {
    market: Market;
    ohlcData: OHLCPoint[];
    isOhlcLoading: boolean;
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
    liveMarketId?: string | null;
}

export function RecurringMarketView({
    market,
    ohlcData,
    isOhlcLoading,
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
    liveMarketId,
}: RecurringMarketViewProps) {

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
    const [countdown, setCountdown] = useState({ mins: 0, secs: 0 });
    useEffect(() => {
        const endTime = windowEndMs ?? new Date(market.endDate).getTime();
        const tick = () => {
            const diff = Math.max(0, endTime - Date.now());
            const totalSecs = Math.floor(diff / 1000);
            setCountdown({ mins: Math.floor(totalSecs / 60), secs: totalSecs % 60 });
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

    // Price To Beat = opening price of the oldest candle in the 1m window
    // Current Price = latest close
    const priceToBeat = ohlcData.length > 0 ? ohlcData[0].open : null;
    const currentPrice = ohlcData.length > 0 ? ohlcData[ohlcData.length - 1].close : null;
    const priceIsUp =
        currentPrice !== null && priceToBeat !== null && currentPrice > priceToBeat;
    const priceDelta =
        currentPrice !== null && priceToBeat !== null
            ? currentPrice - priceToBeat
            : null;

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

    const isExpired = countdown.mins === 0 && countdown.secs === 0;
    const canNavigateSlots = Boolean(slotNavItems && slotNavItems.length > 0 && onSelectSlot);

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
                    {isExpired && liveMarketId && String(liveMarketId) !== String(market.id) ? (
                        <Link
                            to={`/market/${liveMarketId}`}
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
                                : `${String(countdown.mins).padStart(2, '0')}:${String(countdown.secs).padStart(2, '0')}`}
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
                    {isOhlcLoading ? (
                        <div className="flex items-center justify-center h-full text-[#616880] animate-pulse gap-3">
                            <TrendingUp className="w-5 h-5" />
                            <span className="text-[13px]">Loading price data…</span>
                        </div>
                    ) : ohlcData.length > 0 ? (
                        <PriceChart
                            data={ohlcData}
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
            <Card className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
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
                            Trade Up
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
                            Trade Down
                        </button>
                    </div>
                </div>
                <div className="p-0">
                    {activeOutcome?.clobTokenId ? (
                        <OrderBook tokenId={activeOutcome.clobTokenId} side={orderBookSide} />
                    ) : (
                        <div className="p-8 text-center text-muted-foreground/40 italic text-[13px]">
                            No order book available for this market
                        </div>
                    )}
                </div>
            </Card>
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
                {timeSlots.map((slot) => (
                    <button
                        key={slot.id}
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
