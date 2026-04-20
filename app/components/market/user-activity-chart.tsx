'use client';

import React, { useMemo } from 'react';
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
    CartesianGrid,
    Scatter,
    ComposedChart,
    ZAxis,
} from 'recharts';
import { formatET } from '~/utils/utils';
import { UserCircle, ShoppingCart } from 'lucide-react';
import type { OutcomeSeries } from './multi-outcome-chart';

interface UserActivityChartProps {
    outcome: OutcomeSeries;
    interval: string;
}

// ── Mock Activity Data ──────────────────────────────────────────────────
// In a real app, this would come from a 'useTrades' hook or similar
const MOCK_TRADES = [
    { time: Date.now() - 3600000 * 12, price: 0.42, side: 'BUY', amount: '500 YES' },
    { time: Date.now() - 3600000 * 6, price: 0.55, side: 'BUY', amount: '200 YES' },
    { time: Date.now() - 3600000 * 2, price: 0.61, side: 'SELL', amount: '300 YES' },
];

export function UserActivityChart({ outcome, interval }: UserActivityChartProps) {
    // Generate dummy historical path if not provided (should be similar to MultiOutcomeChart)
    const chartData = useMemo(() => {
        const baseTime = Date.now() - (3600000 * 24);
        return Array.from({ length: 50 }).map((_, i) => ({
            timestamp: baseTime + (i * 1800000),
            price: 0.4 + (Math.sin(i / 5) * 0.1) + (i / 100),
        }));
    }, []);

    // Map trades to the chart timeline
    const tradePoints = useMemo(() => {
        return MOCK_TRADES.map(t => ({
            timestamp: t.time,
            price: t.price,
            side: t.side,
            amount: t.amount,
        }));
    }, []);

    return (
        <div className="w-full h-full relative group">
            {/* Legend / Info Overlay */}
            <div className="absolute top-0 right-0 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-sm">
                <UserCircle size={12} className="text-surge-purple" />
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/80">
                    Your Trading Activity
                </span>
            </div>

            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 30, right: 30, bottom: 20, left: 0 }}>
                    <CartesianGrid 
                        vertical={false} 
                        stroke="#ffffff" 
                        strokeOpacity={0.06} 
                        strokeDasharray="4 4" 
                    />
                    <XAxis
                        dataKey="timestamp"
                        type="number"
                        scale="time"
                        domain={['dataMin', 'dataMax']}
                        tickFormatter={v => formatET(new Date(v), 'time24')}
                        stroke="#2D2D2D"
                        tick={{ fill: '#6e747e', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={40}
                    />
                    <YAxis
                        orientation="right"
                        domain={[0, 1]}
                        tickFormatter={v => `${(v * 100).toFixed(0)}%`}
                        stroke="#2D2D2D"
                        tick={{ fill: '#6e747e', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                    />
                    
                    <ZAxis range={[60, 60]} />

                    <Tooltip
                        contentStyle={{ backgroundColor: '#1a1e23', border: '1px solid #2D2D2D', borderRadius: '8px' }}
                        itemStyle={{ color: '#fff', fontSize: '12px' }}
                        labelStyle={{ color: '#6e747e', fontSize: '10px', marginBottom: '4px' }}
                        labelFormatter={v => `${formatET(new Date(v), 'datetime24')} ET`}
                    />

                    {/* The main outcome path */}
                    <Line
                        type="monotone"
                        dataKey="price"
                        stroke={outcome.color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                        strokeOpacity={0.4}
                    />

                    {/* Trade Markers */}
                    <Scatter
                        name="My Trades"
                        data={tradePoints}
                        fill="#8884d8" // Default fill, specific colors handled in shape prop below
                        shape={(props: any) => {
                            const { cx, cy, payload } = props;
                            const isBuy = payload.side === 'BUY';
                            return (
                                <g transform={`translate(${cx - 8}, ${cy - 8})`}>
                                    <circle cx="8" cy="8" r="8" fill={isBuy ? '#22c55e' : '#ef4444'} fillOpacity={0.8} />
                                    <path 
                                        d={isBuy ? "M8 4v8M4 8l4-4 4 4" : "M8 12V4M4 8l4 4 4-4"} 
                                        stroke="white" 
                                        strokeWidth="1.5" 
                                        fill="none" 
                                    />
                                </g>
                            );
                        }}
                    />
                </ComposedChart>
            </ResponsiveContainer>
        </div>
    );
}
