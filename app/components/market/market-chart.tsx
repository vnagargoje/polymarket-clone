'use client';

import { useQuery } from '@tanstack/react-query';
import { useState, useCallback } from 'react';
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    ResponsiveContainer,
} from 'recharts';
import { format } from 'date-fns';

// ── Types ──────────────────────────────────────────────────────────────────

interface PricePoint {
    t: number; // unix timestamp (seconds)
    p: number; // price 0-1
}

interface ChartPoint {
    date: number; // ms timestamp
    price: number;
}

export type ChartInterval = '1h' | '6h' | '1d' | '1w' | '1m' | 'all';

interface MarketChartProps {
    /** clobTokenId of the outcome to chart */
    tokenId: string;
    /** Current live price (0-1) — appended as the rightmost point */
    currentPrice?: number;
    /** Tailwind/hex accent color for the line + fill */
    color?: string;
}

// ── Constants ──────────────────────────────────────────────────────────────

const INTERVALS: { label: string; value: ChartInterval }[] = [
    { label: '1H', value: '1h' },
    { label: '6H', value: '6h' },
    { label: '1D', value: '1d' },
    { label: '1W', value: '1w' },
    { label: '1M', value: '1m' },
    { label: 'ALL', value: 'all' },
];

// X-axis date format per interval
function xTickFormat(timestamp: number, interval: ChartInterval): string {
    const d = new Date(timestamp);
    switch (interval) {
        case '1h': return format(d, 'h:mm a');
        case '6h': return format(d, 'h:mm a');
        case '1d': return format(d, 'h a');
        case '1w': return format(d, 'EEE');
        case '1m': return format(d, 'MMM d');
        case 'all': return format(d, 'MMM');
        default: return format(d, 'MMM d');
    }
}

// ── Fetch ──────────────────────────────────────────────────────────────────

async function fetchPriceHistory(tokenId: string, interval: ChartInterval): Promise<ChartPoint[]> {
    const res = await fetch(`/api/price-history/${tokenId}?interval=${interval}`, {
        cache: 'no-store',
    });
    if (!res.ok) throw new Error('Failed to fetch price history');
    const data = await res.json();
    if (!data.history || !Array.isArray(data.history)) return [];
    return (data.history as PricePoint[]).map(pt => ({
        date: pt.t * 1000,
        price: pt.p,
    }));
}

// ── Custom Tooltip ─────────────────────────────────────────────────────────

function ChartTooltip({
    active,
    payload,
    label,
    interval,
    color,
}: {
    active?: boolean;
    payload?: any[];
    label?: number;
    interval: ChartInterval;
    color: string;
}) {
    if (!active || !payload?.length || label === undefined) return null;
    const price = payload[0].value as number;
    const d = new Date(label);

    const dateStr = interval === '1h' || interval === '6h' || interval === '1d'
        ? format(d, 'MMM d, h:mm a')
        : format(d, 'MMM d, yyyy');

    return (
        <div className="rounded-lg border border-[#2D2D2D] bg-[#1a1e23] px-3 py-2 shadow-xl text-[13px]">
            <p className="text-[#6e747e] mb-0.5">{dateStr}</p>
            <p className="font-bold text-white" style={{ color }}>
                {(price * 100).toFixed(1)}%
            </p>
        </div>
    );
}

// ── Pulsing Endpoint Dot ─────────────────────────────────────────────────

function PulsingEndpointDot(props: any) {
    const { cx, cy, index, dataLength, color } = props;
    if (index !== dataLength - 1 || cx === undefined || cy === undefined) return null;
    return (
        <g>
            {/* Outer pulse ring */}
            <circle cx={cx} cy={cy} r={4} fill="none" stroke={color} strokeWidth={1.5}>
                <animate attributeName="r" values="4;18" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
            </circle>
            {/* Inner pulse ring — staggered */}
            <circle cx={cx} cy={cy} r={4} fill="none" stroke={color} strokeWidth={1}>
                <animate attributeName="r" values="4;18" dur="1.8s" begin="0.7s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.5;0" dur="1.8s" begin="0.7s" repeatCount="indefinite" />
            </circle>
            {/* Solid center dot */}
            <circle cx={cx} cy={cy} r={4} fill={color} stroke="#15191d" strokeWidth={2} />
        </g>
    );
}

// ── Component ──────────────────────────────────────────────────────────────

export function MarketChart({
    tokenId,
    currentPrice,
    color = '#2563EB',
}: MarketChartProps) {
    const [interval, setInterval] = useState<ChartInterval>('all');

    const { data: rawPoints, isLoading } = useQuery({
        queryKey: ['price-history', tokenId, interval],
        queryFn: () => fetchPriceHistory(tokenId, interval),
        staleTime: 60_000,
        refetchInterval: 60_000,
        enabled: !!tokenId,
    });

    // Build final chart data — append live price as last point
    const chartData: ChartPoint[] = (() => {
        const pts = rawPoints ?? [];
        if (pts.length === 0) return [];
        if (currentPrice !== undefined) {
            return [...pts, { date: Date.now(), price: currentPrice }];
        }
        return pts;
    })();

    // Fixed 10%-increment Y-axis — matches Polymarket style
    const prices = chartData.map(p => p.price);
    const minP = prices.length ? Math.max(0, Math.min(...prices) - 0.04) : 0;
    const maxP = prices.length ? Math.min(1, Math.max(...prices) + 0.04) : 1;


    const handleIntervalChange = useCallback((v: ChartInterval) => {
        setInterval(v);
    }, []);

    // ── Skeleton ────────────────────────────────────────────────────────────
    if (isLoading) {
        return (
            <div className="h-[260px] w-full flex flex-col gap-3 animate-pulse px-1">
                {/* Filter buttons skeleton */}
                <div className="flex gap-2 justify-end">
                    {INTERVALS.map(i => (
                        <div key={i.value} className="h-[28px] w-[36px] rounded-[6px] bg-[#2a2e33]" />
                    ))}
                </div>
                <div className="flex-1 rounded-xl bg-[#1a1e23]" />
            </div>
        );
    }

    // ── No data ─────────────────────────────────────────────────────────────
    if (chartData.length === 0) {
        return (
            <div className="h-[260px] flex flex-col">
                <IntervalBar interval={interval} onChange={handleIntervalChange} color={color} />
                <div className="flex-1 flex items-center justify-center text-[#6e747e] text-[13px]">
                    No price history available
                </div>
            </div>
        );
    }

    // Gradient id must be unique per color to avoid cross-chart bleed
    const gradientId = `chartFill-${tokenId.slice(-6)}`;

    return (
        <div className="h-[260px] flex flex-col select-none">
            {/* ── Time Filter Buttons ── */}
            <IntervalBar interval={interval} onChange={handleIntervalChange} color={color} />

            {/* ── Chart ── */}
            <div className="flex-1 min-h-0 mt-1">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                        data={chartData}
                        // margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
                        margin={{ top: 10, right: 38, bottom: 20, left: 0 }}
                    >
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={color} stopOpacity={0.25} />
                                <stop offset="80%" stopColor={color} stopOpacity={0.03} />
                                <stop offset="100%" stopColor={color} stopOpacity={0} />
                            </linearGradient>
                        </defs>

                        <CartesianGrid
                            horizontal={true}
                            vertical={false}
                            stroke="#ffffff"
                            strokeOpacity={0.06}
                            strokeDasharray="4 4"
                        />

                        <XAxis
                            dataKey="date"
                            type="number"
                            scale="time"
                            domain={['dataMin', 'dataMax']}
                            tickFormatter={(v) => xTickFormat(v, interval)}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={50}
                        />

                        <YAxis
                            orientation="right"
                            domain={[minP, maxP]}
                            tickFormatter={(v) => `${Math.round(v * 100)}%`}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            width={36}
                            tickCount={5}
                        />

                        <Tooltip
                            content={
                                <ChartTooltip interval={interval} color={color} />
                            }
                            cursor={{
                                stroke: '#2D2D2D',
                                strokeWidth: 1,
                                strokeDasharray: '4 2',
                            }}
                        />

                        <Area
                            type="monotone"
                            dataKey="price"
                            stroke={color}
                            strokeWidth={2}
                            fillOpacity={1}
                            fill={`url(#${gradientId})`}
                            dot={<PulsingEndpointDot color={color} dataLength={chartData.length} />}
                            activeDot={{ r: 5, fill: color, stroke: '#15191d', strokeWidth: 2 }}
                            isAnimationActive={false}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

// ── Time Filter Bar ────────────────────────────────────────────────────────

function IntervalBar({
    interval,
    onChange,
    color,
}: {
    interval: ChartInterval;
    onChange: (v: ChartInterval) => void;
    color: string;
}) {
    return (
        <div className="flex items-center gap-1 justify-end pb-1">
            {INTERVALS.map(({ label, value }) => {
                const isActive = interval === value;
                return (
                    <button
                        key={value}
                        onClick={() => onChange(value)}
                        className={`px-2 py-1 rounded-[5px] text-[11px] font-bold transition-colors ${isActive
                            ? 'text-white'
                            : 'text-[#6e747e] hover:text-[#c4c7cc] hover:bg-[#22262b]'
                            }`}
                        style={isActive ? { backgroundColor: `${color}22`, color } : undefined}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
