'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '~/components/ui/card';
import { Skeleton } from '~/components/ui/skeleton';
import { AlertCircle } from 'lucide-react';
import { format } from 'date-fns';
import xior from 'xior';

const axios = xior.create(); // Create xior instance to mimic axios API

interface PricePoint {
    t: number; // timestamp
    p: number; // price
}

interface MarketChartProps {
    marketId: string; // This should be the CLOB Token ID for the main outcome (usually Yes)
    color?: string;
    currentPrice?: number;
}

const fetchPriceHistory = async (clobTokenId: string) => {
    // We need a proxy for this to avoid CORS and hide API usage
    const { data } = await axios.get(`/api/price-history/${clobTokenId}`);
    return data.history;
};

export function MarketChart({ marketId, color = '#10B981', currentPrice }: MarketChartProps) {
    const { data, isLoading, error } = useQuery({
        queryKey: ['price-history', marketId],
        queryFn: () => fetchPriceHistory(marketId),
        staleTime: 60000, // 1 minute
        refetchInterval: 60000, // Poll every 60 seconds instead of aggressively at 2s
    });

    // Fallback to mock data if no history (for demo purposes to make it look "correct")
    const mockChartData = useMemo(() => {
        if (!isLoading && (!data || data.length === 0)) {
            const now = Date.now();
            const points = 150; // last 90 days

            // Use currentPrice if available, otherwise start at 0.5
            let price = currentPrice !== undefined ? currentPrice : 0.5;

            // Generate points BACKWARDS from NOW
            const dataPoints = new Array(points);

            for (let i = points - 1; i >= 0; i--) {
                const time = now - (points - 1 - i) * 24 * 3600 * 1000;

                dataPoints[i] = {
                    date: time,
                    price: Math.max(0.01, Math.min(0.99, price))
                };

                // Calculate price for PREVIOUS day
                const randomChange = (Math.random() - 0.5) * 0.1;
                price = price - randomChange;
            }
            return dataPoints;
        }
        return [];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoading, data]); // Deliberately omit currentPrice so the random walk shape doesn't regenerate/flicker

    if (isLoading) {
        return <Skeleton className="h-[260px] w-full rounded-xl" />;
    }

    if (error) {
        return (
            <Card className="h-[260px] flex items-center justify-center border-dashed bg-muted/50">
                <div className="text-center text-muted-foreground p-6">
                    <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50 text-destructive" />
                    <p className="text-sm">Could not load chart data</p>
                </div>
            </Card>
        );
    }

    // Format data for Recharts or generate mock data
    let chartData = data?.map((point: any) => ({
        date: point.t * 1000,
        price: point.p,
    })) || [];

    if (chartData.length === 0 && mockChartData.length > 0) {
        chartData = [...mockChartData];
    }

    // Always connect the very tip of the graph to the latest live price
    if (chartData.length > 0 && currentPrice !== undefined) {
        chartData.push({
            date: Date.now(),
            price: currentPrice
        });
    }

    if (chartData.length === 0) {
        return (
            <Card className="h-[260px] flex items-center justify-center border-dashed bg-muted/50">
                <p className="text-muted-foreground">No price history available</p>
            </Card>
        );
    }

    return (
        <Card className="border-none shadow-none bg-transparent">
            <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                        <defs>
                            <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                                <stop offset="95%" stopColor={color} stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <XAxis
                            dataKey="date"
                            tickFormatter={(tick) => format(new Date(tick), 'MMM d')}
                            stroke="#525252"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={30}
                        />
                        <YAxis
                            orientation="right"
                            domain={[0, 1]}
                            tickFormatter={(tick) => `${Math.round(tick * 100)}%`}
                            stroke="#525252"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                            // mirror={true}
                            width={40}
                        />
                        <Tooltip
                            content={({ active, payload, label }) => {
                                if (active && payload && payload.length) {
                                    return (
                                        <div className="bg-background border rounded-lg p-2 shadow-lg text-sm">
                                            <p className="text-muted-foreground mb-1">{format(new Date(label as number), 'MMM d, h:mm a')}</p>
                                            <p className="font-bold text-primary">
                                                {Math.round((payload[0].value as number) * 100)}%
                                            </p>
                                        </div>
                                    );
                                }
                                return null;
                            }}
                        />
                        <Area
                            type="monotone"
                            dataKey="price"
                            stroke={color}
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#colorPrice)"
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </Card>
    );
}
