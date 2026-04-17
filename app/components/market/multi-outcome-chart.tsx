'use client';

import { useQueries } from '@tanstack/react-query';
import { useState, useMemo } from 'react';
import {
    LineChart,
    Line,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    ResponsiveContainer,
} from 'recharts';
import { formatET } from '~/utils/utils';

// ── Types ──────────────────────────────────────────────────────────────────

interface PricePoint { t: number; p: number; }
interface ChartPoint { date: number; price: number; }
type MergedPoint = { date: number;[tokenId: string]: number };

export type ChartInterval = '1h' | '6h' | '1d' | '1w' | '1m' | 'all';

export interface OutcomeSeries {
    id: string;
    name: string;
    clobTokenId: string;
    color: string;
    currentPrice?: number;
}

interface MultiOutcomeChartProps {
    outcomes: OutcomeSeries[];
    interval: ChartInterval;
}

// ── Constants ──────────────────────────────────────────────────────────────

export const OUTCOME_COLORS = [
    '#6baaf5', // bright blue
    '#1e5ee1', // darker blue
    '#f4ac1c', // yellow/gold
    '#d97706', // orange
    '#a855f7', // purple
    '#10b981', // green
    '#ef4444', // red
    '#06b6d4', // cyan
];

export const INTERVALS: { label: string; value: ChartInterval }[] = [
    { label: '1H', value: '1h' },
    { label: '6H', value: '6h' },
    { label: '1D', value: '1d' },
    { label: '1W', value: '1w' },
    { label: '1M', value: '1m' },
    { label: 'ALL', value: 'all' },
];

// ── Helpers ────────────────────────────────────────────────────────────────

function xTickFormat(ts: number, interval: ChartInterval): string {
    const d = new Date(ts);
    switch (interval) {
        case '1h':
        case '6h': return formatET(d, 'time');
        case '1d': return formatET(d, 'timeShort');
        case '1w': return formatET(d, 'weekday');
        case '1m': return formatET(d, 'date');
        case 'all': return formatET(d, 'month');
    }
}

function tooltipDateFormat(ts: number, interval: ChartInterval): string {
    const d = new Date(ts);
    if (interval === '1h' || interval === '6h' || interval === '1d') {
        return `${formatET(d, 'datetime')} ET`;
    }
    return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });
}

async function fetchPriceHistory(tokenId: string, interval: ChartInterval): Promise<ChartPoint[]> {
    const res = await fetch(`/api/price-history/${tokenId}?interval=${interval}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to fetch price history');
    const data = await res.json();
    if (!data.history || !Array.isArray(data.history)) return [];
    return (data.history as PricePoint[]).map(pt => ({ date: pt.t * 1000, price: pt.p }));
}

/**
 * Merge multiple time series into one flat array for Recharts.
 * Uses longest series as time backbone, finds closest point in each other series.
 */
function mergeOutcomeSeries(
    series: Array<{ tokenId: string; points: ChartPoint[]; currentPrice?: number }>
): MergedPoint[] {
    const nonEmpty = series.filter(s => s.points.length > 0);
    if (nonEmpty.length === 0) return [];

    // Longest series = most granular backbone
    const backbone = nonEmpty.reduce((a, b) => a.points.length >= b.points.length ? a : b);

    return backbone.points.map(pt => {
        const merged: MergedPoint = { date: pt.date };
        series.forEach(s => {
            if (s.points.length === 0) return;
            const closest = s.points.reduce((prev, cur) =>
                Math.abs(cur.date - pt.date) < Math.abs(prev.date - pt.date) ? cur : prev
            );
            merged[s.tokenId] = closest.price;
        });
        return merged;
    });
}

// ── Pulsing Endpoint Dot ─────────────────────────────────────────────────

/** Renders ONLY on the last data point — pulsing live-price indicator */
function PulsingEndpointDot({
    cx,
    cy,
    color,
}: {
    cx: number;
    cy: number;
    color: string;
}) {
    return (
        <g>
            {/* Outer pulse ring — starts immediately */}
            <circle cx={cx} cy={cy} r={4} fill="none" stroke={color} strokeWidth={1.5}>
                <animate attributeName="r" values="4;18" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
            </circle>
            {/* Inner pulse ring — staggered by 0.7s for wave effect */}
            <circle cx={cx} cy={cy} r={4} fill="none" stroke={color} strokeWidth={1}>
                <animate attributeName="r" values="4;18" dur="1.8s" begin="0.7s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.5;0" dur="1.8s" begin="0.7s" repeatCount="indefinite" />
            </circle>
            {/* Solid center dot */}
            <circle cx={cx} cy={cy} r={4} fill={color} stroke="#15191d" strokeWidth={2} />
        </g>
    );
}

// ── Custom Tooltip ─────────────────────────────────────────────────────────

function MultiTooltip({
    active,
    payload,
    label,
    outcomes,
    interval,
}: {
    active?: boolean;
    payload?: any[];
    label?: number;
    outcomes: OutcomeSeries[];
    interval: ChartInterval;
}) {
    if (!active || !payload?.length || label === undefined) return null;

    const sorted = [...payload]
        .filter(e => e.value !== undefined && e.value !== null)
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    return (
        <div className="rounded-lg border border-[#2D2D2D] bg-[#1a1e23] px-3 py-2.5 shadow-xl min-w-[180px]">
            <p className="text-[#6e747e] text-[11px] mb-2 font-medium">
                {tooltipDateFormat(label as number, interval)}
            </p>
            {sorted.map(entry => {
                const o = outcomes.find(o => o.clobTokenId === entry.dataKey);
                return (
                    <div key={entry.dataKey} className="flex items-center gap-2 py-0.5">
                        <span className="text-[9px] shrink-0" style={{ color: entry.color }}>●</span>
                        <span className="text-[#c4c7cc] text-[12px] flex-1 truncate max-w-[140px]">
                            {o?.name ?? entry.dataKey}
                        </span>
                        <span className="font-bold text-[12px] ml-1 shrink-0" style={{ color: entry.color }}>
                            {((entry.value ?? 0) * 100).toFixed(1)}%
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

// ── Time Filter Bar ────────────────────────────────────────────────────────

export function IntervalBar({
    interval,
    onChange,
}: {
    interval: ChartInterval;
    onChange: (v: ChartInterval) => void;
}) {
    return (
        <div className="flex items-center gap-1.5 justify-end">
            {INTERVALS.map(({ label, value }) => {
                const isActive = interval === value;
                return (
                    <button
                        key={value}
                        onClick={() => onChange(value)}
                        className={`px-2 py-1 rounded-[4px] text-[10px] font-black tracking-widest transition-all ${isActive
                            ? 'bg-white/10 text-foreground ring-1 ring-white/10'
                            : 'text-muted-foreground/40 hover:text-muted-foreground/80 hover:bg-white/5'
                            }`}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}

export function ChartFooter({
    volume,
    lastUpdated,
    interval,
    onIntervalChange
}: {
    volume?: string;
    lastUpdated?: string;
    interval: ChartInterval;
    onIntervalChange: (v: ChartInterval) => void;
}) {
    return (
        <div className="flex items-center justify-between mt-8 pt-4 border-t border-white/5">
            <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black text-foreground">
                        {volume || '$0.00'}
                    </span>
                    <span className="text-[11px] font-black text-muted-foreground/40 uppercase tracking-widest">
                        Vol.
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="h-4 w-[1px] bg-white/5" />
                    <span className="text-[11px] font-black text-muted-foreground/40 uppercase tracking-widest">
                        {lastUpdated || 'No Date'}
                    </span>
                </div>
            </div>

            <IntervalBar interval={interval} onChange={onIntervalChange} />
        </div>
    );
}

// ── Component ──────────────────────────────────────────────────────────────

export function MultiOutcomeChart({
    outcomes,
    interval
}: MultiOutcomeChartProps) {

    // Fetch price history for ALL outcomes in parallel
    const queries = useQueries({
        queries: outcomes.map(o => ({
            queryKey: ['price-history', o.clobTokenId, interval],
            queryFn: () => fetchPriceHistory(o.clobTokenId, interval),
            staleTime: 60_000,
            refetchInterval: 60_000,
            enabled: !!o.clobTokenId,
        })),
    });

    const isLoading = queries.some(q => q.isLoading && !q.data);

    // Merge all series into one flat object per timestamp
    const chartData = useMemo(() => {
        const series = outcomes.map((o, i) => ({
            tokenId: o.clobTokenId,
            points: queries[i]?.data ?? [],
            currentPrice: o.currentPrice,
        }));

        // Append live price as final point for each outcome
        const withLive = series.map(s => {
            const o = outcomes.find(x => x.clobTokenId === s.tokenId);
            if (s.points.length > 0 && o?.currentPrice !== undefined) {
                return { ...s, points: [...s.points, { date: Date.now(), price: o.currentPrice }] };
            }
            return s;
        });

        return mergeOutcomeSeries(withLive);
    }, [queries, outcomes, interval]);

    // Fixed 10%-increment Y-axis — matches Polymarket style
    const allPrices = chartData.flatMap(pt =>
        outcomes.map(o => pt[o.clobTokenId]).filter((v): v is number => v !== undefined)
    );
    const rawMax = allPrices.length ? Math.max(...allPrices) : 0.3;
    // Round UP to nearest 10% (e.g. 0.27 → 0.30, 0.36 → 0.40)
    const roundedMax = Math.max(0.2, Math.ceil(rawMax * 10) / 10);
    // Build ticks: [0, 0.10, 0.20, ..., roundedMax]
    const yTicks = Array.from(
        { length: Math.round(roundedMax * 10) + 1 },
        (_, i) => Math.round(i * 10) / 100,
    );


    // ── Skeleton ────────────────────────────────────────────────────────────
    if (isLoading) {
        return <div className="flex-1 rounded-xl bg-[#1a1e23] animate-pulse" />;
    }

    // ── No data ─────────────────────────────────────────────────────────────
    if (chartData.length === 0) {
        return (
            <div className="flex-1 flex items-center justify-center text-[#6e747e] text-[13px]">
                No price history available
            </div>
        );
    }

    const isSingle = outcomes.length === 1;

    return (
        <div className="w-full h-full relative group/chart">
            <ResponsiveContainer width="100%" height="100%">
                {isSingle ? (
                    <AreaChart data={chartData} margin={{ top: 10, right: 38, bottom: 20, left: 0 }}>
                        <defs>
                            <linearGradient id="colorGreen" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#22C55E" stopOpacity={0.25} />
                                <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid horizontal vertical={false} stroke="#ffffff" strokeOpacity={0.06} strokeDasharray="4 4" />
                        <XAxis
                            dataKey="date"
                            type="number"
                            scale="time"
                            domain={['dataMin', 'dataMax']}
                            tickFormatter={v => xTickFormat(v, interval)}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={55}
                        />
                        <YAxis
                            orientation="right"
                            domain={[0, roundedMax]}
                            ticks={yTicks}
                            tickFormatter={v => `${Math.round(v * 100)}%`}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            width={36}
                        />
                        <Tooltip
                            content={<MultiTooltip outcomes={outcomes} interval={interval} />}
                            cursor={{ stroke: '#3D4048', strokeWidth: 1, strokeDasharray: '4 3' }}
                        />
                        {outcomes.map(o => (
                            <Area
                                key={o.clobTokenId}
                                type="monotone"
                                dataKey={o.clobTokenId}
                                stroke="#22C55E"
                                strokeWidth={2.5}
                                fillOpacity={1}
                                fill="url(#colorGreen)"
                                animationDuration={1000}
                                dot={(dotProps: any) => {
                                    if (dotProps.index !== chartData.length - 1) return null;
                                    return (
                                        <PulsingEndpointDot
                                            key={`live-${o.clobTokenId}`}
                                            cx={dotProps.cx}
                                            cy={dotProps.cy}
                                            color="#22C55E"
                                        />
                                    );
                                }}
                                activeDot={{ r: 6, fill: '#22C55E', stroke: '#15191d', strokeWidth: 2 }}
                            />
                        ))}
                    </AreaChart>
                ) : (
                    <LineChart data={chartData} margin={{ top: 10, right: 38, bottom: 20, left: 0 }}>
                        <CartesianGrid horizontal vertical={false} stroke="#ffffff" strokeOpacity={0.06} strokeDasharray="4 4" />
                        <XAxis
                            dataKey="date"
                            type="number"
                            scale="time"
                            domain={['dataMin', 'dataMax']}
                            tickFormatter={v => xTickFormat(v, interval)}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={55}
                        />
                        <YAxis
                            orientation="right"
                            domain={[0, roundedMax]}
                            ticks={yTicks}
                            tickFormatter={v => `${Math.round(v * 100)}%`}
                            stroke="#2D2D2D"
                            tick={{ fill: '#6e747e', fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            width={36}
                        />
                        <Tooltip
                            content={<MultiTooltip outcomes={outcomes} interval={interval} />}
                            cursor={{ stroke: '#3D4048', strokeWidth: 1, strokeDasharray: '4 3' }}
                        />
                        {outcomes.map(o => (
                            <Line
                                key={o.clobTokenId}
                                type="monotone"
                                dataKey={o.clobTokenId}
                                stroke={o.color}
                                strokeWidth={2}
                                dot={(dotProps: any) => {
                                    if (dotProps.index !== chartData.length - 1) return null;
                                    return (
                                        <PulsingEndpointDot
                                            key={`live-${o.clobTokenId}`}
                                            cx={dotProps.cx}
                                            cy={dotProps.cy}
                                            color={o.color}
                                        />
                                    );
                                }}
                                activeDot={{ r: 5, fill: o.color, stroke: '#15191d', strokeWidth: 2 }}
                                isAnimationActive={false}
                                connectNulls
                            />
                        ))}
                    </LineChart>
                )}
            </ResponsiveContainer>
        </div>
    );
}
