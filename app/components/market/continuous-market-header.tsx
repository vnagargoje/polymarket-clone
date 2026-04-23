import React, { useEffect, useState } from 'react';
import { Market } from '~/types';
import { fetchOHLCData, fetchCurrentPrice } from '~/services/api/prices';
import { formatCurrency, cn } from '~/utils/utils';
import { motion } from 'framer-motion';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface ContinuousMarketHeaderProps {
    market: Market;
    assetSymbol: string;
    currentPrice?: number | null;
}

function RollingDigit({ digit, color = "text-red-500" }: { digit: string, color?: string }) {
    const num = parseInt(digit);
    return (
        <div className="h-[40px] overflow-hidden leading-[40px] flex flex-col items-center">
            <motion.div
                key={digit}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className={cn("text-[32px] font-bold tabular-nums leading-none", color)}
            >
                {digit}
            </motion.div>
        </div>
    );
}

function RollingNumber({ value, color }: { value: string, color?: string }) {
    return (
        <div className="flex">
            {value.split('').map((d, i) => (
                <RollingDigit key={i} digit={d} color={color} />
            ))}
        </div>
    );
}

export function ContinuousMarketHeader({ market, assetSymbol, currentPrice: propCurrentPrice }: ContinuousMarketHeaderProps) {
    const [priceToBeat, setPriceToBeat] = useState<number | null>(null);
    const [internalCurrentPrice, setInternalCurrentPrice] = useState<number | null>(null);
    const [timeLeft, setTimeLeft] = useState<{ mins: string, secs: string }>({ mins: '00', secs: '00' });
    const [clockOffset, setClockOffset] = useState(0);

    const currentPrice = propCurrentPrice !== undefined ? propCurrentPrice : internalCurrentPrice;

    useEffect(() => {
        if (!market || !assetSymbol) return;

        const startTime = market.eventStartTime || market.startDate;
        if (!startTime || !market.endDate) return;

        const getTagSlug = (tag?: string | { slug?: string; label?: string }) => {
            if (!tag) {
                return '';
            }
            if (typeof tag === 'string') {
                return tag.toUpperCase();
            }

            return (tag.slug || tag.label || '').toUpperCase();
        };

        // Calculate duration from tags (e.g., 5M, 15M, 1H)
        const durationTag = market.tags?.find((tag) =>
            ['5M', '15M', '1H', '1D'].includes(getTagSlug(tag))
        );

        let durationMs = 0;
        if (durationTag) {
            const slug = getTagSlug(durationTag);
            if (slug === '5M') durationMs = 5 * 60 * 1000;
            else if (slug === '15M') durationMs = 15 * 60 * 1000;
            else if (slug === '1H') durationMs = 60 * 60 * 1000;
            else if (slug === '1D') durationMs = 24 * 60 * 60 * 1000;
        }

        // Fallback: Parse title for duration (e.g. "15 Minutes", "Hourly", "5 Minutes")
        if (durationMs === 0 && market.title) {
            const title = market.title.toLowerCase();
            if (title.includes('5 minute')) durationMs = 5 * 60 * 1000;
            else if (title.includes('15 minute')) durationMs = 15 * 60 * 1000;
            else if (title.includes('hourly') || title.includes('1 hour')) durationMs = 60 * 60 * 1000;
            else if (title.includes('daily') || title.includes('24 hour')) durationMs = 24 * 60 * 60 * 1000;
        }

        // The comparison range start is exactly 'duration' before the end date, aligned to the minute
        const endTimestampMs = new Date(market.endDate).getTime();
        const startTimestampMs = durationMs > 0
            ? Math.floor((endTimestampMs - durationMs) / 60000) * 60000
            : Math.floor(new Date(startTime).getTime() / 60000) * 60000;

        const fetchTarget = async () => {
            try {
                // Fetch the exact opening price at the start time
                const klines = await fetchOHLCData(assetSymbol, '1m', 1, startTimestampMs);
                if (klines && klines.length > 0) {
                    setPriceToBeat(klines[0].open);
                } else {
                    // Fallback to current price if historical is missing
                    const current = await fetchCurrentPrice(assetSymbol);
                    if (current) setPriceToBeat(current);
                }
            } catch (e) {
                console.error("Failed to fetch price to beat", e);
            }
        };

        fetchTarget();

        // Only poll if currentPrice is not provided via props
        if (propCurrentPrice === undefined) {
            const pollCurrentPrice = async () => {
                const current = await fetchCurrentPrice(assetSymbol);
                if (current) setInternalCurrentPrice(current);
            };

            pollCurrentPrice();
            const interval = setInterval(pollCurrentPrice, 2000);
            return () => clearInterval(interval);
        }
    }, [market, assetSymbol, propCurrentPrice]);

    // Clock Sync logic
    useEffect(() => {
        const syncClock = async () => {
            try {
                const start = Date.now();
                const res = await fetch('/api/server-time');
                if (res.ok) {
                    const data = await res.json();
                    const end = Date.now();
                    const latency = (end - start) / 2;
                    // serverTime - localTimeAtServerArrival
                    setClockOffset(data.time - (end - latency));
                }
            } catch (e) {
                // Fail silently
            }
        };
        syncClock();
        // Re-sync every 5 minutes to prevent drift
        const interval = setInterval(syncClock, 300000);
        return () => clearInterval(interval);
    }, []);

    // Timer logic
    useEffect(() => {
        if (!market?.endDate) return;
        const endTimestamp = new Date(market.endDate).getTime();

        const updateTimer = () => {
            const now = Date.now() + clockOffset;
            const diff = endTimestamp - now;

            if (diff <= 0) {
                setTimeLeft({ mins: '00', secs: '00' });
                return;
            }

            const minutes = Math.floor(Math.max(0, diff) / 60000);
            const seconds = Math.floor((Math.max(0, diff) % 60000) / 1000);

            setTimeLeft({
                mins: minutes.toString().padStart(2, '0'),
                secs: seconds.toString().padStart(2, '0')
            });
        };

        updateTimer();
        const timerInterval = setInterval(updateTimer, 1000);
        return () => clearInterval(timerInterval);
    }, [market?.endDate, clockOffset]);

    const priceDiff = (currentPrice || 0) - (priceToBeat || 0);
    const isUp = priceDiff >= 0;

    return (
        <div className="flex flex-row justify-between items-end mt-4 mb-2 pb-6 border-b border-white/5">
            <div className="flex flex-row gap-8">
                <div className="flex flex-col gap-1">
                    <span className="text-sm text-gray-400 font-medium">Price To Beat</span>
                    <span className="text-2xl font-bold text-gray-300">
                        {priceToBeat ? formatCurrency(priceToBeat) : '---'}
                    </span>
                </div>
                <div className="flex flex-col gap-1">
                    <div className="flex flex-row items-center gap-2">
                        <span className="text-sm text-gray-400 font-medium">Current Price</span>
                        {currentPrice && priceToBeat && (
                            <motion.span
                                key={currentPrice}
                                initial={{ opacity: 0.5, y: -2 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`text-xs font-bold flex items-center gap-1 ${isUp ? 'text-green-500' : 'text-red-500'}`}
                            >
                                {isUp ? <TrendingUp size={12} strokeWidth={3} /> : <TrendingDown size={12} strokeWidth={3} />}
                                {formatCurrency(Math.abs(priceDiff)).replace('.00', '')}
                            </motion.span>
                        )}
                    </div>
                    <span className="text-2xl font-bold text-white">
                        {currentPrice ? formatCurrency(currentPrice) : '---'}
                    </span>
                </div>
            </div>

            <div className="flex flex-col items-center">
                <div className="flex flex-row items-center gap-8">
                    <div className="flex flex-col items-center min-w-[50px]">
                        <RollingNumber value={timeLeft.mins} color="text-[#ef4444]" />
                        <span className="text-[12px] text-[#616880] font-black uppercase tracking-widest mt-1">Mins</span>
                    </div>
                    <div className="flex flex-col items-center min-w-[50px]">
                        <RollingNumber value={timeLeft.secs} color="text-[#ef4444]" />
                        <span className="text-[12px] text-[#616880] font-black uppercase tracking-widest mt-1">Secs</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
