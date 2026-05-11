import { useState, useMemo } from 'react';
import { Search, ChevronLeft, ChevronRight, ExternalLink, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatCurrency, formatPercent, cn, formatDate, formatET, type UserTrade } from '~/utils/utils';
import { Button } from '~/components/ui/button';
import { Link } from 'react-router';
import { getOutcomeDisplayLabel } from '~/utils/market-utils';

interface Position {
    asset: string;
    conditionId: string;
    title: string;
    outcome: string;
    size: number;
    avgPrice: number;
    curPrice: number;
    cashPnl: number;
    percentPnl: number;
    endDate: string;
    eventSlug?: string;
    icon?: string;
    status?: 'WIN' | 'LOSS' | 'OPEN';
    redeemable?: boolean;
    redeemableAmount?: number;
    currentValue?: number;
    outcomeIndex?: number;
    negativeRisk?: boolean;
    initialValue?: number;
}

interface PortfolioTableProps {
    activePositions: Position[];
    closedPositions: Position[];
    trades?: UserTrade[];
    onClaimPosition?: (position: {
        conditionId: string;
        outcomeIndex: number;
        size: number;
        negativeRisk?: boolean;
    }) => void;
    isClaiming?: boolean;
}

export function PortfolioTable({ activePositions, closedPositions, trades = [], onClaimPosition, isClaiming }: PortfolioTableProps) {
    const [activeTab, setActiveTab] = useState<'active' | 'history' | 'trades'>('active');
    const [searchQuery, setSearchQuery] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 7;

    const data = activeTab === 'active' ? activePositions : closedPositions;

    const filteredData = useMemo(() => {
        return data.filter(item =>
            item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.outcome.toLowerCase().includes(searchQuery.toLowerCase())
        );
    }, [data, searchQuery]);

    const stats = useMemo(() => {
        // Use cashPnl to determine win/loss instead of the unreliable status field
        const won = closedPositions.filter(p => p.cashPnl > 0).length;
        const lost = closedPositions.filter(p => p.cashPnl < 0).length;
        return { won, lost };
    }, [closedPositions]);

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);
    const paginatedData = filteredData.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    return (
        <div className="space-y-6">
            {/* Top Navigation Tabs (Outside Card) */}
            <div className="flex items-center justify-between border-b border-white/[0.05] px-2 mb-2">
                <div className="flex items-center gap-10">
                    <button
                        onClick={() => { setActiveTab('active'); setCurrentPage(1); }}
                        className={cn(
                            "relative pb-4 text-[15px] font-semibold transition-all",
                            activeTab === 'active' ? "text-white" : "text-[#404557] hover:text-[#616880]"
                        )}
                    >
                        Active Polls
                        {activeTab === 'active' && (
                            <motion.div layoutId="mainTabUnderline" className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-white" />
                        )}
                    </button>
                    <button
                        onClick={() => { setActiveTab('history'); setCurrentPage(1); }}
                        className={cn(
                            "relative pb-4 text-[15px] font-semibold transition-all",
                            activeTab === 'history' ? "text-white" : "text-[#404557] hover:text-[#616880]"
                        )}
                    >
                        Poll History
                        {activeTab === 'history' && (
                            <motion.div layoutId="mainTabUnderline" className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-white" />
                        )}
                    </button>
                    <button
                        onClick={() => { setActiveTab('trades'); setCurrentPage(1); }}
                        className={cn(
                            "relative pb-4 text-[15px] font-semibold transition-all",
                            activeTab === 'trades' ? "text-white" : "text-[#404557] hover:text-[#616880]"
                        )}
                    >
                        Trade History
                        {activeTab === 'trades' && (
                            <motion.div layoutId="mainTabUnderline" className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-white" />
                        )}
                    </button>
                </div>

                <div className="pb-4 text-[11px] font-semibold  text-[#404557] uppercase tracking-wider">
                    {activeTab === 'trades' ? `${trades.length} trades` : `${filteredData.length} total positions`}
                </div>
            </div>

            {activeTab === 'trades' ? (
                <TradeHistorySection trades={trades} />
            ) : (
                <div className="bg-[#161a24] border border-white/[0.03] rounded-3xl overflow-hidden shadow-2xl">
                    {/* Card Header (Title & Search) */}
                    <div className="p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <h2 className="text-xl font-black text-white tracking-tight">
                            {activeTab === 'active' ? 'Active Polls' : 'Poll History'}
                        </h2>

                        <div className="relative group max-w-sm w-full">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#404557] group-focus-within:text-surge-purple transition-colors" />
                            <input
                                type="text"
                                placeholder="Search markets..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full bg-[#0d0e12] border border-white/[0.03] rounded-2xl py-2.5 pl-11 pr-5 text-sm focus:outline-none focus:ring-1 focus:ring-surge-purple/30 transition-all placeholder:text-[#404557]"
                            />
                        </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="border-y border-white/[0.03] bg-[#0e1116]">
                                    <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[40%]">Market</th>
                                    {activeTab === 'active' ? (
                                        <>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">Entry</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">Price</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">Size</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">P&L</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] text-right w-[12%]">Action</th>
                                        </>
                                    ) : (
                                        <>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] text-center w-[12%]">Side</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">Wagered</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[12%]">P&L</th>
                                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[24%]">Resolved</th>
                                        </>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.03]">
                                <AnimatePresence mode="wait">
                                    {paginatedData.length > 0 ? paginatedData.map((pos) => (
                                        <motion.tr
                                            key={`${pos.conditionId}-${pos.outcome}`}
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            exit={{ opacity: 0 }}
                                            className="hover:bg-white/[0.01] transition-colors group"
                                        >
                                            {/* Market Column (Shared with variations) */}
                                            <td className="py-6 px-7 max-w-lg">
                                                <div className="flex items-center gap-4">
                                                    {activeTab === 'active' && (
                                                        <div className="w-10 h-10 rounded-xl bg-[#111218] flex items-center justify-center shrink-0 border border-white/[0.08] shadow-inner">
                                                            {pos.icon ? (
                                                                <img src={pos.icon} className="w-6 h-6 rounded-full" alt="" />
                                                            ) : (
                                                                <div className="w-6 h-6 rounded-lg bg-surge-purple/20 flex items-center justify-center">
                                                                    <span className="text-[10px] font-black text-surge-purple uppercase">B</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                    <div className="space-y-1.5">
                                                        <h4 className="text-sm font-semibold text-[#E1E4E8] leading-tight group-hover:text-surge-purple transition-all duration-300">
                                                            {pos.title}
                                                        </h4>
                                                        <div className="flex items-center gap-2 text-[11px] font-medium text-[#404557]">
                                                            <span className="text-surge-blue/70">
                                                                {pos.eventSlug?.split('-')[0] || 'Market'}
                                                            </span>
                                                            <span>•</span>
                                                            {activeTab === 'active' ? (
                                                                <>
                                                                    <span>Closes {formatDate(pos.endDate)}</span>
                                                                    <span className={cn(
                                                                        "text-[9px] font-black px-1.5 py-0.5 rounded tracking-tighter uppercase ml-1",
                                                                        (pos.outcome.toLowerCase() === 'yes' || pos.outcome.toLowerCase() === 'up') ? "bg-surge-green/10 text-surge-green" : "bg-surge-red/10 text-surge-red"
                                                                    )}>
                                                                        {getOutcomeDisplayLabel(pos.title, pos.outcome)}
                                                                    </span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <span>Today</span>
                                                                    <span>•</span>
                                                                    <span className="opacity-70">Placed {formatDate(pos.endDate)}</span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {activeTab === 'active' ? (
                                                <>
                                                    {/* ACTIVE Tab Columns */}
                                                    <td className="py-6 px-7">
                                                        <span className="text-sm font-semibold text-[#E1E4E8] tracking-tight">{formatCurrency(pos.avgPrice)}</span>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <div className="space-y-0.5">
                                                            <p className={cn(
                                                                "text-sm font-semibold",
                                                                pos.curPrice >= pos.avgPrice ? "text-surge-green" : "text-surge-red"
                                                            )}>
                                                                {formatCurrency(pos.curPrice)}
                                                            </p>
                                                            <p className="text-[10px] font-semibold text-[#404557] uppercase tracking-tighter">Live</p>
                                                        </div>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <div className="space-y-0.5">
                                                            <p className="text-sm font-semibold text-[#E1E4E8] tracking-tight">{pos.size.toLocaleString()} <span className="text-[#404557] font-medium text-[11px]">shares</span></p>
                                                            <p className="text-[10px] font-medium text-[#404557]">{pos.initialValue !== undefined ? formatCurrency(pos.initialValue) : formatCurrency(pos.size * pos.avgPrice)} cost</p>
                                                        </div>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <div className="space-y-1">
                                                            <p className={cn(
                                                                "text-sm font-semibold tracking-tight",
                                                                pos.cashPnl >= 0 ? "text-surge-green" : "text-surge-red"
                                                            )}>
                                                                {pos.cashPnl >= 0 ? '+' : ''}{formatCurrency(pos.cashPnl)}
                                                            </p>
                                                            <p className={cn(
                                                                "text-[10px] font-semibold opacity-60",
                                                                pos.percentPnl >= 0 ? "text-surge-green" : "text-surge-red"
                                                            )}>
                                                                {formatPercent(pos.percentPnl)}
                                                            </p>
                                                        </div>
                                                    </td>
                                                    <td className="py-6 px-7 text-right">
                                                        {pos.redeemable ? (
                                                            <Button
                                                                size="sm"
                                                                disabled={!pos.redeemable || isClaiming}
                                                                onClick={() => onClaimPosition?.({
                                                                    conditionId: pos.conditionId,
                                                                    outcomeIndex: Number(pos.outcomeIndex) || 0,
                                                                    size: Number(pos.size) || 0,
                                                                    negativeRisk: pos.negativeRisk,
                                                                })}
                                                                className={cn(
                                                                    "text-[10px] font-black px-4 h-8 rounded-lg shadow-lg transition-all active:scale-[0.98]",
                                                                    isClaiming ? "bg-muted/20 text-muted-foreground border border-border/50" : "bg-surge-purple hover:bg-surge-purple/90 text-white shadow-surge-purple/20"
                                                                )}
                                                            >
                                                                {isClaiming ? 'Claiming…' : `Claim ${formatCurrency(pos.redeemableAmount ?? pos.currentValue ?? 0)}`}
                                                            </Button>
                                                        ) : (
                                                            <Link to={`/event/${pos.eventSlug || pos.conditionId}`}>
                                                                <Button variant="ghost" size="sm" className="bg-[#1a1c22] border border-white/[0.05] hover:bg-white/[0.08] text-[10px] font-black px-4 h-8 rounded-lg transition-all">
                                                                    Manage
                                                                </Button>
                                                            </Link>
                                                        )}
                                                    </td>
                                                </>
                                            ) : (
                                                <>
                                                    {/* HISTORY Tab Columns */}
                                                    <td className="py-6 px-7 text-center">
                                                        <span className={cn(
                                                            "inline-flex items-center justify-center min-w-[56px] h-7 px-3 rounded-lg text-[10px] font-black tracking-tighter uppercase",
                                                            (pos.outcome.toLowerCase() === 'yes' || pos.outcome.toLowerCase() === 'up') ? "bg-surge-green/10 text-surge-green border border-surge-green/10" :
                                                                (pos.outcome.toLowerCase() === 'no' || pos.outcome.toLowerCase() === 'down') ? "bg-surge-red/10 text-surge-red border border-surge-red/10" :
                                                                    "bg-surge-blue/10 text-surge-blue border border-surge-blue/10"
                                                        )}>
                                                            {getOutcomeDisplayLabel(pos.title, pos.outcome)}
                                                        </span>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <span className="text-sm font-semibold text-[#E1E4E8] tracking-tight">
                                                            {formatCurrency(pos.size * pos.avgPrice)}
                                                        </span>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <div className="space-y-1">
                                                            <p className={cn(
                                                                "text-sm font-semibold tracking-tight",
                                                                pos.cashPnl >= 0 ? "text-surge-green" : "text-surge-red"
                                                            )}>
                                                                {pos.cashPnl >= 0 ? '+' : ''}{formatCurrency(pos.cashPnl)}
                                                            </p>
                                                            <p className={cn(
                                                                "text-[10px] font-semibold opacity-60",
                                                                pos.percentPnl >= 0 ? "text-surge-green" : "text-surge-red"
                                                            )}>
                                                                {formatPercent(pos.percentPnl)}
                                                            </p>
                                                        </div>
                                                    </td>
                                                    <td className="py-6 px-7">
                                                        <div className="space-y-1">
                                                            <span className={cn(
                                                                "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-tighter border",
                                                                (pos.status === 'WIN' || pos.cashPnl > 0)
                                                                    ? "bg-surge-green/10 text-surge-green border-surge-green/10" 
                                                                    : "bg-surge-red/10 text-surge-red border-surge-red/10"
                                                            )}>
                                                                {(pos.status === 'WIN' || pos.cashPnl > 0) ? 'WON' : 'LOST'}
                                                            </span>
                                                            <p className="text-[10px] font-medium text-[#404557] opacity-70">
                                                                {formatDate(pos.endDate)}
                                                            </p>
                                                        </div>
                                                    </td>
                                                </>
                                            )}
                                        </motion.tr>
                                    )) : (
                                        <tr>
                                            <td colSpan={activeTab === 'active' ? 6 : 5} className="py-20 text-center">
                                                <div className="flex flex-col items-center gap-3">
                                                    <div className="w-12 h-12 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-center text-[#404557]">
                                                        <Search className="w-6 h-6" />
                                                    </div>
                                                    <p className="text-sm font-medium text-[#616880]">No results found for your search.</p>
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </AnimatePresence>
                            </tbody>
                        </table>
                    </div>

                    {/* Footer */}
                    <div className="p-7 flex items-center justify-between bg-[#0e1116] border-t border-white/[0.03]">
                        <div className="flex items-center gap-4 text-xs font-medium text-[#404557]">
                            <p>
                                Showing {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, filteredData.length)} of {filteredData.length} bets
                            </p>
                            {activeTab === 'history' && (
                                <>
                                    <span className="w-1.5 h-1.5 rounded-full bg-surge-green/50" />
                                    <p className="text-[#616880]"><span className="text-surge-green font-bold">{stats.won}</span> won</p>
                                    <span className="w-1.5 h-1.5 rounded-full bg-surge-red/50" />
                                    <p className="text-[#616880]"><span className="text-surge-red font-bold">{stats.lost}</span> lost</p>
                                </>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            <Button
                                variant="ghost"
                                size="icon"
                                disabled={currentPage === 1}
                                onClick={() => setCurrentPage(prev => prev - 1)}
                                className="w-9 h-9 rounded-xl hover:bg-white/[0.05] disabled:opacity-20 border border-transparent"
                            >
                                <ChevronLeft className="w-4 h-4 text-[#E1E4E8]" />
                            </Button>

                            <div className="flex items-center gap-1">
                                {[...Array(totalPages)].map((_, i) => (
                                    <Button
                                        key={i + 1}
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setCurrentPage(i + 1)}
                                        className={cn(
                                            "w-9 h-9 rounded-xl text-xs font-semibold transition-all border",
                                            currentPage === i + 1
                                                ? "bg-surge-purple text-white border-surge-purple/50 shadow-[0_0_20px_rgba(168,85,247,0.2)]"
                                                : "text-[#404557] hover:text-white hover:bg-white/[0.05] border-transparent"
                                        )}
                                    >
                                        {i + 1}
                                    </Button>
                                ))}
                            </div>

                            <Button
                                variant="ghost"
                                size="icon"
                                disabled={currentPage === totalPages || totalPages === 0}
                                onClick={() => setCurrentPage(prev => prev + 1)}
                                className="w-9 h-9 rounded-xl hover:bg-white/[0.05] disabled:opacity-20 border border-transparent"
                            >
                                <ChevronRight className="w-4 h-4 text-[#E1E4E8]" />
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function TradeHistorySection({ trades }: { trades: UserTrade[] }) {
    const [page, setPage] = useState(1);
    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(trades.length / perPage));
    const slice = trades.slice((page - 1) * perPage, page * perPage);

    return (
        <div className="bg-[#161a24] border border-white/[0.03] rounded-3xl overflow-hidden shadow-2xl">
            <div className="p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <h2 className="text-xl font-black text-white tracking-tight">Trade History</h2>
                    <p className="text-[11px] font-medium text-[#616880] mt-1">Every buy / sell you&apos;ve placed on Polymarket</p>
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="border-y border-white/[0.03] bg-[#0e1116]">
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[45%]">Market</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[10%]">Side</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[10%]">Outcome</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[10%]">Size</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[10%]">Price</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] w-[10%]">USDC</th>
                            <th className="py-4 px-7 text-[10px] font-semibold text-[#616880] uppercase tracking-[0.1em] text-right w-[15%]">When</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.03]">
                        {slice.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-20 text-center">
                                    <div className="flex flex-col items-center gap-3">
                                        <div className="w-12 h-12 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-center text-[#404557]">
                                            <Search className="w-6 h-6" />
                                        </div>
                                        <p className="text-sm font-medium text-[#616880]">No trades yet.</p>
                                    </div>
                                </td>
                            </tr>
                        ) : slice.map((t) => {
                            const marketLinkTarget = t.eventSlug || t.slug || t.conditionId;
                            const isBuy = t.side === 'BUY';
                            return (
                                <motion.tr
                                    key={t.id}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="hover:bg-white/[0.01] transition-colors group"
                                >
                                    <td className="py-5 px-7 max-w-lg">
                                        <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 rounded-xl bg-[#111218] flex items-center justify-center shrink-0 border border-white/[0.08] shadow-inner">
                                                {t.icon ? (
                                                    <img src={t.icon} className="w-6 h-6 rounded-full" alt="" />
                                                ) : (
                                                    <div className="w-6 h-6 rounded-lg bg-surge-purple/20 flex items-center justify-center">
                                                        <span className="text-[10px] font-black text-surge-purple uppercase">T</span>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="space-y-1 min-w-0">
                                                {marketLinkTarget ? (
                                                    <Link to={`/event/${marketLinkTarget}`} className="text-sm font-semibold text-[#E1E4E8] leading-tight truncate block group-hover:text-surge-purple transition-colors">
                                                        {t.title || 'Untitled market'}
                                                    </Link>
                                                ) : (
                                                    <span className="text-sm font-semibold text-[#E1E4E8] leading-tight truncate block">
                                                        {t.title || 'Untitled market'}
                                                    </span>
                                                )}
                                                {t.transactionHash && (
                                                    <a
                                                        href={`https://polygonscan.com/tx/${t.transactionHash}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 text-[10px] font-medium text-[#404557] hover:text-surge-blue transition-colors"
                                                    >
                                                        {t.transactionHash.slice(0, 6)}…{t.transactionHash.slice(-4)}
                                                        <ExternalLink className="w-3 h-3" />
                                                    </a>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-5 px-7">
                                        <span className={cn(
                                            "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-tighter border",
                                            isBuy ? "bg-surge-green/10 text-surge-green border-surge-green/10" : "bg-surge-red/10 text-surge-red border-surge-red/10"
                                        )}>
                                            {isBuy ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                                            {t.side}
                                        </span>
                                    </td>
                                    <td className="py-5 px-7">
                                        <span className={cn(
                                            "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-tighter border",
                                            (t.outcome?.toLowerCase() === 'yes' || t.outcome?.toLowerCase() === 'up') ? "bg-surge-green/10 text-surge-green border border-surge-green/10" :
                                                (t.outcome?.toLowerCase() === 'no' || t.outcome?.toLowerCase() === 'down') ? "bg-surge-red/10 text-surge-red border border-surge-red/10" :
                                                    "bg-surge-blue/10 text-surge-blue border-surge-blue/10"
                                        )}>
                                            {getOutcomeDisplayLabel(t.title || '', t.outcome || '') || '—'}
                                        </span>
                                    </td>
                                    <td className="py-5 px-7 text-sm font-semibold text-[#E1E4E8]">
                                        {t.size.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                                    </td>
                                    <td className="py-5 px-7 text-sm font-medium text-[#A1A1AA]">
                                        {(t.price * 100).toFixed(1)}¢
                                    </td>
                                    <td className="py-5 px-7 text-sm font-semibold text-[#E1E4E8]">
                                        {formatCurrency(t.usdcSize)}
                                    </td>
                                    <td className="py-5 px-7 text-right">
                                        <div className="space-y-0.5">
                                            <p className="text-[11px] font-semibold text-[#E1E4E8]">{formatDate(new Date(t.timestamp).toISOString())}</p>
                                            <p className="text-[10px] font-medium text-[#616880]">{formatET(t.timestamp, 'time')}</p>
                                        </div>
                                    </td>
                                </motion.tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {trades.length > perPage && (
                <div className="p-7 flex items-center justify-between bg-[#0e1116] border-t border-white/[0.03]">
                    <p className="text-xs font-medium text-[#404557]">
                        Showing {(page - 1) * perPage + 1}-{Math.min(page * perPage, trades.length)} of {trades.length} trades
                    </p>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="icon" disabled={page === 1} onClick={() => setPage(p => p - 1)} className="w-9 h-9 rounded-xl hover:bg-white/[0.05] disabled:opacity-20 border border-transparent">
                            <ChevronLeft className="w-4 h-4 text-[#E1E4E8]" />
                        </Button>
                        <span className="text-xs font-semibold text-[#C4C7CC] px-2">{page} / {totalPages}</span>
                        <Button variant="ghost" size="icon" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="w-9 h-9 rounded-xl hover:bg-white/[0.05] disabled:opacity-20 border border-transparent">
                            <ChevronRight className="w-4 h-4 text-[#E1E4E8]" />
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
