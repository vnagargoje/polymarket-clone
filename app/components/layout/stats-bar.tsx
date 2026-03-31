import React, { useEffect, useState } from 'react';
import { cn } from '~/utils/utils';

interface StatItemProps {
    label: string;
    value: string;
    valueColor?: string;
    showSeparator?: boolean;
}

const StatItem = ({ label, value, valueColor, showSeparator = true }: StatItemProps) => (
    <div className="flex flex-1 items-center justify-center relative px-4 py-3 min-w-[120px]">
        <div className="flex flex-col items-center">
            <span className="text-[9px] uppercase tracking-[0.15em] text-[#8b8e9b] font-black mb-1.5 leading-none">
                {label}
            </span>
            <span className={cn(
                "text-[15px] font-black tracking-tight leading-none",
                valueColor || "text-foreground"
            )}>
                {value}
            </span>
        </div>
        {showSeparator && (
            <div className="absolute right-0 top-1/2 -translate-y-1/2 h-8 w-[1px] bg-white/[0.05]" />
        )}
    </div>
);

export function StatsBar() {
    const [stats, setStats] = useState({
        totalVolume: '$1.24B',
        totalPolls: '2,841',
        tradersToday: '48,312',
        btc: '$97,240',
        eth: '$3,412',
    });

    useEffect(() => {
        const fetchPrices = async () => {
            try {
                // Fetch real prices from Binance for BTC and ETH
                const [btcRes, ethRes] = await Promise.all([
                    fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT').then(r => r.json()),
                    fetch('https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT').then(r => r.json())
                ]);

                if (btcRes.price && ethRes.price) {
                    setStats(prev => ({
                        ...prev,
                        btc: `$${Math.round(parseFloat(btcRes.price)).toLocaleString()}`,
                        eth: `$${Math.round(parseFloat(ethRes.price)).toLocaleString()}`
                    }));
                }
            } catch (err) {
                console.error('Failed to fetch real-time crypto prices:', err);
            }
        };

        fetchPrices();
        const interval = setInterval(fetchPrices, 30000); // Update every 30 seconds
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="w-full bg-[#0d0e12] pt-4 pb-2">
            <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8">
                {/* Glowing Stats Container */}
                <div className="relative group">
                    {/* Sharp Neon Border Glow - Figma Match */}
                    <div className="relative flex flex-wrap lg:flex-nowrap items-center justify-between py-1 bg-[#0d0e12] border border-[#7c3aed]/60 rounded-md shadow-[0_0_8px_rgba(124,58,237,0.4)] overflow-hidden">
                        <StatItem label="Total Volume" value={stats.totalVolume} />
                        <StatItem label="Total Polls" value={stats.totalPolls} />
                        <StatItem label="Traders Today" value={stats.tradersToday} />
                        <StatItem label="BTC" value={stats.btc} valueColor="text-surge-gold" />
                        <StatItem label="ETH" value={stats.eth} valueColor="text-surge-purple" showSeparator={false} />
                    </div>
                </div>
            </div>
        </div>
    );
}
