import { Clock, TrendingUp, DollarSign } from 'lucide-react';
import { formatCurrency, formatPercent, cn } from '~/utils/utils';

interface PortfolioStatsProps {
    openPositions: number;
    unrealizedPnL: number;
    totalInvested: number;
    closedPositions: number;
    winRate: number;
    totalPnL: number;
    percentPnL: number;
    avgWinnings: number;
    recentResults: boolean[]; // true for win, false for loss
}

export function PortfolioStats({
    openPositions,
    unrealizedPnL,
    totalInvested,
    closedPositions,
    winRate,
    totalPnL,
    percentPnL,
    avgWinnings,
    recentResults
}: PortfolioStatsProps) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            {/* Positions in Progress */}
            <div className="bg-[#161a24] border border-white/[0.03] rounded-3xl p-5 relative overflow-hidden group hover:border-surge-purple/20 transition-all duration-500 shadow-2xl">
                <div className="flex justify-between items-start mb-4">
                    <p className="text-[13px] font-medium text-[#616880]">Positions in progress</p>
                    <div className="w-9 h-9 rounded-xl bg-surge-purple/10 flex items-center justify-center text-surge-purple border border-surge-purple/10">
                        <Clock className="w-4.5 h-4.5" />
                    </div>
                </div>

                <div className="flex items-end justify-between mb-5">
                    <div>
                        <h3 className="text-4xl font-black text-white tracking-tighter">{openPositions}</h3>
                        <p className="text-[13px] font-medium text-[#616880] mt-1">Open Positions</p>
                    </div>
                    <div className="text-right">
                        <p className={cn(
                            "text-xl font-bold tracking-tight",
                            unrealizedPnL >= 0 ? "text-surge-green" : "text-surge-red"
                        )}>
                            {unrealizedPnL >= 0 ? '+' : ''}{formatCurrency(unrealizedPnL)}
                        </p>
                        <p className="text-[13px] font-medium text-[#616880] mt-1">Unrealized PnL</p>
                    </div>
                </div>

                <div className="pt-4 border-t border-white/[0.05] flex items-center justify-between">
                    <p className="text-[13px] font-medium text-[#404557]">Total Invested</p>
                    <p className="text-sm font-bold text-[#E1E4E8] tracking-tight">{formatCurrency(totalInvested)}</p>
                </div>

                <div className="absolute top-0 right-0 w-32 h-32 bg-surge-purple/5 blur-[60px] rounded-full -mr-16 -mt-16 pointer-events-none" />
            </div>

            {/* Lifetime Trades */}
            <div className="bg-[#161a24] border border-white/[0.03] rounded-3xl p-5 relative overflow-hidden group hover:border-surge-blue/20 transition-all duration-500 shadow-2xl">
                <div className="flex justify-between items-start mb-4">
                    <p className="text-[13px] font-medium text-[#616880]">Lifetime trades</p>
                    <div className="w-9 h-9 rounded-xl bg-surge-blue/10 flex items-center justify-center text-surge-blue border border-surge-blue/10">
                        <TrendingUp className="w-4.5 h-4.5" />
                    </div>
                </div>

                <div className="mb-5">
                    <h3 className="text-4xl font-black text-white tracking-tighter">{closedPositions}</h3>
                    <p className="text-[13px] font-medium text-[#616880] mt-1">Closed Positions</p>
                </div>

                <div className="pt-4 border-t border-white/[0.05] flex items-center justify-between">
                    <p className="text-[13px] font-medium text-[#404557]">Win Rate</p>
                    <p className="text-sm font-bold text-surge-green tracking-tight">{winRate.toFixed(1)}%</p>
                </div>

                <div className="absolute top-0 right-0 w-32 h-32 bg-surge-blue/5 blur-[60px] rounded-full -mr-16 -mt-16 pointer-events-none" />
            </div>

            {/* Net Earnings */}
            <div className="bg-[#161a24] border border-white/[0.03] rounded-3xl p-5 relative overflow-hidden group hover:border-surge-green/20 transition-all duration-500 shadow-2xl">
                <div className="flex justify-between items-start mb-4">
                    <p className="text-[13px] font-medium text-[#616880]">Net earnings</p>
                    <div className="w-9 h-9 rounded-xl bg-surge-green/10 flex items-center justify-center text-surge-green border border-surge-green/10">
                        <DollarSign className="w-4.5 h-4.5" />
                    </div>
                </div>

                <div className="mb-5">
                    <div className="flex items-baseline gap-2">
                        <h3 className={cn(
                            "text-3xl font-black tracking-tight",
                            totalPnL >= 0 ? "text-surge-green" : "text-surge-red"
                        )}>
                            {totalPnL >= 0 ? '+' : ''}{formatCurrency(totalPnL)}
                        </h3>
                        <p className={cn(
                            "text-xs font-bold",
                            percentPnL >= 0 ? "text-surge-green/70" : "text-surge-red/70"
                        )}>
                            {formatPercent(percentPnL)}
                        </p>
                    </div>
                    <p className="text-[13px] font-medium text-[#616880] mt-1">Total PnL (Realized)</p>
                </div>

                <div className="pt-4 border-t border-white/[0.05] flex items-center justify-between">
                    <p className="text-[13px] font-medium text-[#404557]">Avg. Winnings</p>
                    <p className="text-sm font-bold text-surge-green tracking-tight">{formatCurrency(avgWinnings)}</p>
                </div>

                <div className="absolute top-0 right-0 w-32 h-32 bg-surge-green/5 blur-[60px] rounded-full -mr-16 -mt-16 pointer-events-none" />
            </div>
        </div>
    );
}
