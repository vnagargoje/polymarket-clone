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
import { format } from 'date-fns';
import type { OHLCPoint } from '~/services/api/prices';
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
    livePrice?: number | null;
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
    onHover,
    livePrice
}: PriceChartProps) {
    const chartType = isCandlestick !== undefined ? (isCandlestick ? 'candlestick' : 'line') : type || 'line';
    const [hoveredPoint, setHoveredPoint] = React.useState<OHLCPoint | null>(null);

    React.useEffect(() => {
        onHover?.(hoveredPoint);
    }, [hoveredPoint, onHover]);

    const chartData = useMemo(() => {
        let processed = data.map(d => ({
            ...d,
            top: Math.max(d.open, d.close),
            bottom: Math.min(d.open, d.close),
            height: Math.abs(d.open - d.close),
            timestamp: d.time * 1000
        }));

        if (livePrice && processed.length > 0) {
            const lastPoint = processed[processed.length - 1];
            // If the last point is older than 30 seconds, append the live price
            if (Date.now() - lastPoint.timestamp > 30000) {
                processed.push({
                    ...lastPoint,
                    close: livePrice,
                    high: Math.max(lastPoint.high, livePrice),
                    low: Math.min(lastPoint.low, livePrice),
                    timestamp: Date.now()
                });
            } else {
                // Otherwise update the last point
                processed[processed.length - 1] = {
                    ...lastPoint,
                    close: livePrice,
                    high: Math.max(lastPoint.high, livePrice),
                    low: Math.min(lastPoint.low, livePrice),
                    timestamp: Date.now()
                };
            }
        }
        return processed;
    }, [data, livePrice]);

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
                        tickFormatter={v => format(new Date(v), 'HH:mm')}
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
                        labelFormatter={v => format(new Date(v), 'MMM d, HH:mm')}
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
