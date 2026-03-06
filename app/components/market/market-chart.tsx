'use client';

import { useQuery } from '@tanstack/react-query';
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

// X-axis date format
function xTickFormat(timestamp: number): string {
    const d = new Date(timestamp);
    return format(d, 'MMM');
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
    color,
}: {
    active?: boolean;
    payload?: any[];
    label?: number;
    color: string;
}) {
    if (!active || !payload?.length || label === undefined) return null;
    const price = payload[0].value as number;
    const d = new Date(label);

    const dateStr = format(d, 'MMM d, yyyy');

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
    const { data: rawPoints, isLoading } = useQuery({
        queryKey: ['price-history', tokenId, 'all'],
        queryFn: () => fetchPriceHistory(tokenId, 'all'),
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

    // ── Skeleton ────────────────────────────────────────────────────────────
    if (isLoading) {
        return (
            <div className="h-[260px] w-full flex flex-col gap-3 animate-pulse px-1">
                <div className="flex-1 rounded-xl bg-[#1a1e23]" />
            </div>
        );
    }

    // ── No data ─────────────────────────────────────────────────────────────
    if (chartData.length === 0) {
        return (
            <div className="h-[260px] flex flex-col">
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
                            tickFormatter={(v) => xTickFormat(v)}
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
                                <ChartTooltip color={color} />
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
