import React, { useEffect, useState } from 'react';
import { cn } from '~/utils/utils';

interface StatItemProps {
    label: string;
    value: string;
    valueColor?: string;
    showSeparator?: boolean;
    loading?: boolean;
}

const StatItem = ({ label, value, valueColor, showSeparator = true, loading }: StatItemProps) => (
    <div className="flex flex-1 items-center justify-center relative px-4 py-3 min-w-[120px]">
        <div className="flex flex-col items-center">
            <span className="text-[9px] uppercase tracking-[0.15em] text-[#8b8e9b] font-black mb-1.5 leading-none">
                {label}
            </span>
            <span className={cn(
                "text-[15px] font-black tracking-tight leading-none transition-all duration-300",
                loading ? "opacity-40 animate-pulse" : "opacity-100",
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

interface GlobalStats {
    totalVolume: string;
    totalMarkets: string;
    tradersToday: string;
    btc: string;
    eth: string;
}

const LOADING_STATS: GlobalStats = {
    totalVolume: '...',
    totalMarkets: '...',
    tradersToday: '...',
    btc: '...',
    eth: '...',
};

export function StatsBar() {
    const [stats, setStats] = useState<GlobalStats>(LOADING_STATS);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let mounted = true;

        const refresh = async () => {
            try {
                const res = await fetch('/api/stats');
                if (!res.ok) return;
                const data = await res.json();
                if (!mounted) return;

                setStats(prev => ({
                    totalVolume: data.totalVolume ?? prev.totalVolume,
                    totalMarkets: data.totalMarkets ?? prev.totalMarkets,
                    tradersToday: data.tradersToday ?? prev.tradersToday,
                    btc: data.btc ?? prev.btc,
                    eth: data.eth ?? prev.eth,
                }));
            } catch {
                // keep existing values
            } finally {
                if (mounted) setLoading(false);
            }
        };

        refresh();
        const interval = setInterval(refresh, 30_000);
        return () => {
            mounted = false;
            clearInterval(interval);
        };
    }, []);

    return (
        <div className="w-full bg-[#0d0e12] pt-4 pb-2">
            <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8">
                <div className="relative group">
                    <div className="relative flex flex-wrap lg:flex-nowrap items-center justify-between py-1 bg-[#0d0e12] border border-[#7c3aed]/60 rounded-md shadow-[0_0_8px_rgba(124,58,237,0.4)] overflow-hidden">
                        <StatItem label="Total Volume" value={stats.totalVolume} loading={loading} />
                        <StatItem label="Active Markets" value={stats.totalMarkets} loading={loading} />
                        <StatItem label="Traders Today" value={stats.tradersToday} loading={loading} />
                        <StatItem label="BTC" value={stats.btc} valueColor="text-surge-gold" loading={loading} />
                        <StatItem label="ETH" value={stats.eth} valueColor="text-surge-purple" showSeparator={false} loading={loading} />
                    </div>
                </div>
            </div>
        </div>
    );
}
