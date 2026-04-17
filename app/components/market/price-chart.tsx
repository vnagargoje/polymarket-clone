'use client';

import React, { useMemo } from 'react';
import {
    ComposedChart,
    Line,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
    CartesianGrid,
    ReferenceLine,
} from 'recharts';
import type { OHLCPoint } from '~/services/api/prices';
import { formatET } from '~/utils/utils';
import type { ChartInterval } from './multi-outcome-chart';

interface PriceChartProps {
    data: OHLCPoint[];
    isCandlestick?: boolean;
    type?: 'candlestick' | 'line'; // Keep for backward compatibility if any, though grep showed only one usage
    color?: string;
    assetLabel?: string;
    targetPrice?: number | null;
    onHover?: (point: OHLCPoint | null) => void;
    interval?: ChartInterval;
}

// ── Custom Candlestick Shape ──────────────────────────────────────────────

const Candlestick = (props: any) => {
    const { x, y, width, height, open, close, high, low } = props;
    const isUp = close >= open;
    const color = isUp ? '#22c55e' : '#ef4444';

    const ratio = Math.abs(height) / Math.abs(open - close);
    const wickTop = y + (isUp ? (open - high) * ratio : (close - high) * ratio);
    const wickBottom = y + (isUp ? (open - low) * ratio : (close - low) * ratio);

    const centerX = x + width / 2;

    return (
        <g>
            {/* Wick (High-Low Line) */}
            <line
                x1={centerX}
                y1={wickTop}
                x2={centerX}
                y2={wickBottom}
                stroke={color}
                strokeWidth={1.5}
            />
            {/* Body (Open-Close Rect) */}
            <rect
                x={x}
                y={y}
                width={width}
                height={Math.max(1, height)} // ensure at least 1px visible
                fill={color}
                stroke={color}
            />
        </g>
    );
};

// ── Component ──────────────────────────────────────────────────────────────

export function PriceChart({
    data = [],
    isCandlestick,
    type,
    color = '#f4ac1c',
    assetLabel,
    targetPrice,
    onHover
}: PriceChartProps) {
    const chartType = isCandlestick !== undefined ? (isCandlestick ? 'candlestick' : 'line') : type || 'line';
    const [hoveredPoint, setHoveredPoint] = React.useState<OHLCPoint | null>(null);

    React.useEffect(() => {
        onHover?.(hoveredPoint);
    }, [hoveredPoint, onHover]);

    const chartData = useMemo(() => {
        return data.map(d => ({
            ...d,
            // For candlestick body height/y
            top: Math.max(d.open, d.close),
            bottom: Math.min(d.open, d.close),
            height: Math.abs(d.open - d.close),
            // timestamp used for XAxis
            timestamp: d.time * 1000
        }));
    }, [data]);

    if (!data.length) return null;

    const minPrice = Math.min(...data.map(d => d.low), targetPrice || Infinity) * 0.999;
    const maxPrice = Math.max(...data.map(d => d.high), targetPrice || -Infinity) * 1.001;

    return (
        <div className="w-full h-full relative">
            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                    data={chartData}
                    margin={{ top: 10, right: 30, bottom: 20, left: 0 }}
                    onMouseMove={(e: any) => {
                        if (e && e.activePayload) {
                            setHoveredPoint(e.activePayload[0].payload);
                        }
                    }}
                    onMouseLeave={() => setHoveredPoint(null)}
                >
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
                        domain={[minPrice, maxPrice]}
                        tickFormatter={v => {
                            if (v >= 1000) return `$${(v / 1000).toFixed(0)}k`;
                            return `$${v.toLocaleString()}`;
                        }}
                        stroke="#2D2D2D"
                        tick={{ fill: '#6e747e', fontSize: 10, fontWeight: '700' }}
                        tickLine={false}
                        axisLine={false}
                        width={45}
                    />
                    <Tooltip
                        contentStyle={{ backgroundColor: '#1a1e23', border: '1px solid #2D2D2D', borderRadius: '8px' }}
                        itemStyle={{ color: '#fff', fontSize: '12px' }}
                        labelStyle={{ color: '#6e747e', fontSize: '10px', marginBottom: '4px' }}
                        labelFormatter={v => `${formatET(new Date(v), 'datetime24')} ET`}
                        formatter={(value: any) => [`$${parseFloat(value).toLocaleString()}`, 'Price']}
                    />

                    {chartType === 'line' ? (
                        <Line
                            type="monotone"
                            dataKey="close"
                            stroke={color}
                            strokeWidth={2}
                            dot={false}
                            activeDot={{ r: 4, fill: color, stroke: '#0d0e12', strokeWidth: 2 }}
                            isAnimationActive={false}
                        />
                    ) : (
                        <Bar
                            dataKey="bottom"
                            shape={<Candlestick />}
                            isAnimationActive={false}
                        />
                    )}

                    {/* Target Price Line - Figma Match */}
                    {targetPrice && (
                        <ReferenceLine
                            y={targetPrice}
                            stroke="#7c3aed"
                            strokeDasharray="5 5"
                            strokeOpacity={0.6}
                            label={{
                                position: 'right',
                                value: `$${targetPrice.toLocaleString()} target`,
                                fill: '#7c3aed',
                                fontSize: 10,
                                fontWeight: '900',
                                className: 'uppercase tracking-widest'
                            }}
                        />
                    )}
                </ComposedChart>
            </ResponsiveContainer>
        </div>
    );
}
