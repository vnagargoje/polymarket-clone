import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAccount } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useSearchParams } from 'react-router';
import { PortfolioStats } from '~/components/portfolio/portfolio-stats';
import { PortfolioTable } from '~/components/portfolio/portfolio-table';
import { getPublicProfile, getPositions, getClosedPositions, getUserTrades, truncateMiddle, cn, type UserTrade } from '~/utils/utils';
import { Button } from '~/components/ui/button';
import { Wallet, ShieldCheck, Calendar, ExternalLink, Loader2, Search } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTradingWallet } from '~/hooks/use-trading-wallet';
import { useToast } from '~/hooks/use-toast';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';

export default function PortfolioPage() {
    const { address: connectedAddress } = useAccount();
    const { walletAddress: tradingWalletAddress } = useTradingWallet();
    const [searchParams, setSearchParams] = useSearchParams();
    const { openConnectModal } = useConnectModal();

    // Address resolution:
    //   1. ?address=… in the URL always wins (used to view someone else's profile)
    //   2. Otherwise use the user's trading wallet — which is the Polymarket
    //      proxy (Gnosis Safe) when signatureType=2. All positions / trades on
    //      data-api are keyed by this proxy address, NOT the EOA.
    //   3. Fall back to the connected EOA if no proxy is set yet.
    const address = searchParams.get('address') || tradingWalletAddress || connectedAddress;
    const isOwnProfile = !!connectedAddress && (
        address === connectedAddress || address === tradingWalletAddress
    );

    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [activeRaw, setActiveRaw] = useState<any[]>([]);
    const [closedRaw, setClosedRaw] = useState<any[]>([]);
    const [tradesRaw, setTradesRaw] = useState<UserTrade[]>([]);
    const [activityRaw, setActivityRaw] = useState<any[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [locallyClaimedConditions, setLocallyClaimedConditions] = useState<Set<string>>(new Set());

    // Hydrate claimed wins from localStorage on mount
    useEffect(() => {
        try {
            const saved = localStorage.getItem('pm_claimed_wins');
            if (saved) {
                const list = JSON.parse(saved);
                if (Array.isArray(list)) {
                    setLocallyClaimedConditions(new Set(list.map(s => String(s).toLowerCase())));
                }
            }
        } catch (e) {
            console.error("Failed to hydrate claim cache", e);
        }
    }, []);

    const { toast } = useToast();

    // Move normalization logic to component level so it can be reused in polling
    const normalizeAllData = useCallback((
        activeRaw: any[],
        closedRaw: any[],
        tradesRaw: any[],
        localWins: Set<string> = new Set(),
        livePrices: Record<string, number> = {},
        activityRaw: any[] = []
    ) => {
        const tradeMap: Record<string, { size: number, totalPaid: number, outcome: string, title: string, endDate: any, isRedeemed: boolean, isLossRedeemed?: boolean, conditionId: string }> = {};
        (tradesRaw || []).forEach((t: any) => {
            const key = t.conditionId || t.slug || t.title;
            const cid = String(t.conditionId || '').toLowerCase();
            if (!key) return;
            if (!tradeMap[key]) {
                tradeMap[key] = { size: 0, totalPaid: 0, outcome: t.outcome, title: t.title, endDate: t.timestamp, isRedeemed: false, conditionId: cid };
            }

            // Check for redemption events in the trade history or in our local persistent cache
            const isRedeem = (t.side || '').toUpperCase() === 'REDEEM' || (t.type || '').toUpperCase() === 'REDEEM' || t.isRedemption || localWins.has(cid);
            if (isRedeem) {
                tradeMap[key].isRedeemed = true;
            } else if (t.side === 'BUY') {
                tradeMap[key].size += Number(t.size);
                tradeMap[key].totalPaid += Number(t.usdcSize);
            } else if (t.side === 'SELL') {
                tradeMap[key].size -= Number(t.size);
                tradeMap[key].totalPaid -= Number(t.usdcSize);
            }
        });

        // Also incorporate raw on-chain activity redemptions to instantly match real-time blockchain claims
        (activityRaw || []).forEach((act: any) => {
            const cid = String(act.conditionId || '').toLowerCase();
            if (act.type === 'REDEEM' || act.isRedemption) {
                const redeemedAmount = Number(act.size || act.usdcSize || 0);
                if (redeemedAmount > 0) {
                    Object.keys(tradeMap).forEach(key => {
                        if (tradeMap[key].conditionId === cid || key.toLowerCase() === cid) {
                            tradeMap[key].isRedeemed = true;
                            tradeMap[key].isLossRedeemed = false;
                        }
                    });
                } else {
                    // It is a verified LOSS redemption (worthless token burn)
                    // Only flag as loss if we haven't already marked it as redeemed/win
                    Object.keys(tradeMap).forEach(key => {
                        if (tradeMap[key].conditionId === cid || key.toLowerCase() === cid) {
                            if (!tradeMap[key].isRedeemed) {
                                tradeMap[key].isRedeemed = false;
                                tradeMap[key].isLossRedeemed = true;
                            }
                        }
                    });
                }
            }
        });

        const normalize = (pos: any) => {
            const key = pos.conditionId || pos.slug || pos.title;
            const tradeInfo = key ? tradeMap[key] : null;

            const rawSize = pos.size || pos.originalSize || pos.initialSize || pos.amount || tradeInfo?.size || 0;
            const size = Number(rawSize) || 0;
            const rawAvgPrice = pos.avgPrice || pos.entryPrice || (tradeInfo && tradeInfo.size > 0 ? (tradeInfo.totalPaid / tradeInfo.size) : 0);
            const avgPrice = Number(rawAvgPrice) || 0;

            // PRIORITY: Use live websocket price if available, otherwise fallback to API curPrice.
            const livePrice = livePrices[pos.clobTokenId] ?? livePrices[pos.asset] ?? livePrices[pos.tokenId];
            const rawCurPrice = Number(livePrice ?? pos.curPrice ?? pos.currentPrice);
            const curPrice = Number.isFinite(rawCurPrice) ? rawCurPrice : 0;

            const invested = size * avgPrice;
            const currentVal = size * curPrice;
            const isResolved = curPrice <= 0.01 || curPrice >= 0.99;

            let cashPnl = 0;
            let status = pos.status || 'OPEN';

            // Copying exact logic from your-positions.tsx
            if (tradeInfo?.isRedeemed && !tradeInfo?.isLossRedeemed) {
                // If redeemed, payout is size * 1
                cashPnl = size - tradeInfo.totalPaid;
                status = 'WIN';
            } else if (isResolved && pos.cashPnl !== undefined && pos.cashPnl !== 0) {
                // Only fall back to API cashPnl when market is resolved and cashPnl is non-zero
                cashPnl = Number(pos.cashPnl);
            } else {
                // ACTIVE trade: ALWAYS use live price-based calculation for visual accuracy
                cashPnl = currentVal - invested;
            }

            const percentPnl = invested > 0 ? (cashPnl / invested) * 100 : 0;

            // Only mark as redeemable if it's explicitly claimable OR (resolved and won)
            const isWin = status === 'WIN' || cashPnl > 0;
            const explicitRedeemable = Boolean(pos.redeemable || pos.claimable || Number(pos.redeemableAmount) > 0);
            const redeemable = isWin && explicitRedeemable;
            const redeemableAmount = redeemable ? Number(pos.redeemableAmount ?? pos.currentValue ?? 0) : 0;

            // DATE FIX: Extract from title to prevent "May 11" errors for "May 12" intervals.
            let endDate = pos.endDate || '';
            const titleStr = pos.title || '';
            if (titleStr) {
                const dateMatch = titleStr.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/i);
                if (dateMatch) {
                    const tDate = new Date(`${dateMatch[0]}, ${new Date().getFullYear()} 12:00:00 UTC`);
                    const originalDate = new Date(endDate);
                    if (!isNaN(tDate.getTime()) && (isNaN(originalDate.getTime()) || tDate > originalDate)) {
                        endDate = tDate.toISOString();
                    }
                }
            }

            return {
                ...pos,
                cashPnl,
                percentPnl: Number.isFinite(percentPnl) ? percentPnl : 0,
                redeemableAmount,
                redeemable,
                isResolved,
                status: status === 'OPEN' ? (cashPnl > 0.005 ? 'WIN' : cashPnl < -0.005 ? 'LOSS' : 'OPEN') : status,
                size,
                avgPrice,
                curPrice,
                title: titleStr,
                outcome: pos.outcome || '',
                endDate,
            };
        };

        const nActive = (activeRaw || []).map(normalize);
        let nClosed = (closedRaw || []).map(normalize);

        nActive.forEach(p => {
            if (p.isResolved || p.status === 'RESOLVED' || p.status === 'CLOSED') {
                const alreadyInClosed = nClosed.some(c => (c.conditionId || c.slug || c.title) === (p.conditionId || p.slug || p.title));
                if (!alreadyInClosed) nClosed.push({ ...p, status: p.cashPnl > 0 ? 'WIN' : 'LOSS' });
            }
        });

        // Reconciliation for trades missing from API positions
        Object.entries(tradeMap).forEach(([key, info]) => {
            const inActive = nActive.some(p => (p.conditionId || p.slug || p.title) === key);
            const inClosed = nClosed.some(p => (p.conditionId || p.slug || p.title) === key);
            if (!inActive && !inClosed && info.size > 0) {
                // Determine if it was likely a win or loss
                let status = 'LOSS';
                let cashPnl = -(info.totalPaid);
                if (info.isRedeemed && !info.isLossRedeemed) {
                    status = 'WIN';
                    cashPnl = info.size - info.totalPaid;
                }

                nClosed.push(normalize({
                    title: info.title, outcome: info.outcome, size: info.size,
                    avgPrice: info.totalPaid / info.size, curPrice: 0, cashPnl, status, endDate: info.endDate,
                }));
            }
        });

        return {
            active: nActive,
            closed: nClosed.sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime())
        };
    }, []);

    useEffect(() => {
        if (!address) {
            setLoading(false);
            return;
        }

        const fetchData = async () => {
            setLoading(true);
            try {
                const [prof, active, closed, userTrades, activity] = await Promise.all([
                    getPublicProfile(address),
                    getPositions(address),
                    getClosedPositions(address),
                    getUserTrades(address, { limit: 200 }),
                    fetch(`/api/data/activity?user=${address}&limit=200`).then(r => r.ok ? r.json() : []).catch(() => []),
                ]);

                setActiveRaw(active || []);
                setClosedRaw(closed || []);
                setTradesRaw(userTrades || []);
                setActivityRaw(activity || []);
                setProfile(prof);
            } catch (error) {
                console.error("Error fetching portfolio data:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [address]);

    // Live Prices Subscription
    const tokenIds = useMemo(() => {
        const ids = new Set<string>();
        activeRaw.forEach(p => {
            const tid = p.clobTokenId || p.asset || p.tokenId;
            if (tid) ids.add(tid);
        });
        return Array.from(ids);
    }, [activeRaw]);

    const livePrices = useRealTimePrices(tokenIds);

    // Final Normalized Data with Live Overrides
    const { activePositions, closedPositions } = useMemo(() => {
        const { active: nActive, closed: nClosed } = normalizeAllData(
            activeRaw,
            closedRaw,
            tradesRaw,
            locallyClaimedConditions,
            livePrices,
            activityRaw
        );

        // Filter active list: hide resolved positions unless they have a claimable payout
        const filteredActive = nActive.filter(p => {
            const isResolved = p.isResolved || p.status === 'RESOLVED' || p.status === 'CLOSED';
            if (!isResolved) return true;

            // If resolved, only keep it if it's a win AND it is still redeemable
            const isWin = p.cashPnl > 0 || p.status === 'WIN';
            const isRedeemable = p.redeemable && p.redeemableAmount > 0;
            const notClaimedLocally = !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase());

            return isWin && isRedeemable && notClaimedLocally;
        });

        return {
            activePositions: filteredActive,
            closedPositions: nClosed
        };
    }, [activeRaw, closedRaw, tradesRaw, locallyClaimedConditions, livePrices, activityRaw, normalizeAllData]);


    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchInput.startsWith('0x') && searchInput.length === 42) {
            setSearchParams({ address: searchInput });
        }
    };

    if (!address && !loading) {
        return (
            <div className="container max-w-screen-xl mx-auto py-20 px-4 text-center">
                <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="max-w-md mx-auto bg-[#16171d] border border-border/50 rounded-3xl p-10 shadow-2xl space-y-6"
                >
                    <div className="w-20 h-20 bg-surge-purple/10 rounded-2xl flex items-center justify-center mx-auto text-surge-purple mb-4">
                        <Search className="w-10 h-10" />
                    </div>
                    <h1 className="text-3xl font-bold tracking-tight">View Any Portfolio</h1>
                    <p className="text-muted-foreground leading-relaxed">
                        Enter a wallet address to view their active positions and performance history.
                    </p>

                    <form onSubmit={handleSearch} className="space-y-4">
                        <div className="relative">
                            <input
                                type="text"
                                placeholder="0x..."
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                className="w-full bg-[#0d0e12] border border-border/50 rounded-xl py-3 pl-4 pr-12 text-sm focus:outline-none focus:ring-1 focus:ring-surge-purple/50 focus:border-surge-purple/50 transition-all"
                            />
                            <Button
                                type="submit"
                                size="icon"
                                variant="ghost"
                                className="absolute right-1 top-1 text-muted-foreground hover:text-surge-purple"
                            >
                                <Search className="w-5 h-5" />
                            </Button>
                        </div>
                        <div className="flex items-center gap-4">
                            <div className="h-px flex-1 bg-border/30" />
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">or</span>
                            <div className="h-px flex-1 bg-border/30" />
                        </div>
                        <Button
                            type="button"
                            onClick={openConnectModal}
                            className="w-full bg-white/5 hover:bg-white/10 text-white font-bold h-12 border border-border/50 rounded-xl transition-all"
                        >
                            Connect Your Wallet
                        </Button>
                    </form>
                </motion.div>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="container max-w-screen-xl mx-auto py-32 flex flex-col items-center justify-center gap-4">
                <Loader2 className="w-10 h-10 text-surge-purple animate-spin" />
                <p className="text-muted-foreground font-bold animate-pulse">Fetching live data...</p>
            </div>
        );
    }

    // Calculate aggregate stats
    const totalInvested = activePositions.reduce((acc, pos) => acc + (Number(pos.size) * Number(pos.avgPrice || 0)), 0);
    const unrealizedPnL = activePositions.reduce((acc, pos) => acc + (Number(pos.cashPnl) || 0), 0);
    const totalPnL = closedPositions.reduce((acc, pos) => acc + (Number(pos.cashPnl) || 0), 0);
    const totalClosed = closedPositions.length;
    const wins = closedPositions.filter(pos => (Number(pos.cashPnl) || 0) > 0).length;
    const winRate = totalClosed > 0 ? (wins / totalClosed) * 100 : 0;
    const avgWinnings = wins > 0 ? closedPositions.filter(pos => (Number(pos.cashPnl) || 0) > 0).reduce((acc, pos) => acc + Number(pos.cashPnl), 0) / wins : 0;
    const percentPnL = totalInvested > 0 ? (unrealizedPnL / totalInvested) * 100 : 0;

    return (
        <div className="container max-w-screen-xl mx-auto py-8 px-4 md:px-6 lg:px-8">
            {/* Profile Header */}
            <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-10">
                <div className="flex items-center gap-5">
                    <div className="relative">
                        <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-surge-purple to-surge-blue p-1 shadow-2xl">
                            <div className="w-full h-full rounded-[20px] bg-[#0d0e12] flex items-center justify-center overflow-hidden">
                                {profile?.profileImage ? (
                                    <img src={profile.profileImage} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <span className="text-3xl font-black text-surge-purple">
                                        {profile?.name?.[0]?.toUpperCase() || 'S'}
                                    </span>
                                )}
                            </div>
                        </div>
                        {profile?.verifiedBadge && (
                            <div className="absolute -bottom-1 -right-1 bg-surge-blue text-white w-7 h-7 rounded-full flex items-center justify-center border-4 border-[#0d0e12] shadow-lg">
                                <ShieldCheck className="w-3.5 h-3.5" />
                            </div>
                        )}
                    </div>
                    <div className="space-y-1">
                        <h1 className="text-3xl font-black tracking-tight flex items-center gap-3">
                            {profile?.name || truncateMiddle(address || '')}
                            {(totalInvested > 1000 || totalClosed > 50) && (
                                <div className="px-2 py-0.5 rounded-lg bg-surge-purple/10 text-surge-purple text-[10px] font-bold uppercase tracking-widest border border-surge-purple/20">
                                    Pro
                                </div>
                            )}
                        </h1>
                        <div className="flex items-center gap-4 text-sm font-medium text-muted-foreground">
                            <a
                                href={`https://polygonscan.com/address/${address}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer group"
                            >
                                <Wallet className="w-4 h-4 text-surge-purple group-hover:scale-110 transition-transform" />
                                {truncateMiddle(address || '', 6, 4)}
                                <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </a>
                            <div className="w-1 h-1 rounded-full bg-border" />
                            <div className="flex items-center gap-1.5">
                                <Calendar className="w-4 h-4 text-surge-blue" />
                                Joined {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', year: 'numeric' }) : 'Recently'}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3 w-full md:w-auto">
                    {isOwnProfile ? (
                        <>
                            <Button variant="outline" className="flex-1 md:flex-none border-border/50 rounded-xl font-bold h-11 px-6 hover:bg-white/5 transition-all">
                                Edit Profile
                            </Button>
                        </>
                    ) : (
                        <Button
                            onClick={openConnectModal}
                            className="bg-surge-purple hover:bg-surge-purple/90 text-white rounded-xl font-bold h-11 px-8 shadow-lg shadow-surge-purple/20 transition-all"
                        >
                            Follow Trader
                        </Button>
                    )}
                </div>
            </header>

            <PortfolioStats
                openPositions={activePositions.length}
                unrealizedPnL={unrealizedPnL}
                totalInvested={totalInvested}
                closedPositions={totalClosed}
                winRate={winRate}
                totalPnL={totalPnL}
                percentPnL={percentPnL}
                avgWinnings={avgWinnings}
                recentResults={closedPositions.slice(0, 5).map(p => (Number(p.cashPnl) || 0) > 0)}
            />

            {/* Main Table Content */}
            <section className="mt-12 space-y-6">
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold tracking-tight">Active Polls</h2>
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground bg-[#16171d] px-3 py-1.5 rounded-lg border border-border/30">
                        <span className="w-2 h-2 rounded-full bg-surge-green animate-pulse" />
                        Live Monitoring
                    </div>
                </div>
                <PortfolioTable
                    activePositions={activePositions}
                    closedPositions={closedPositions}
                    trades={tradesRaw}
                />
            </section>
        </div>
    );
}

// SEO Best Practices
export function meta() {
    return [
        { title: "Portfolio | SURGE Prediction Markets" },
        { name: "description", content: "View your active positions, trading performance, and net earnings on the SURGE platform." },
    ];
}