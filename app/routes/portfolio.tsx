import { useState, useEffect, useCallback } from 'react';
import { useAccount } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useSearchParams } from 'react-router';
import { PortfolioStats } from '~/components/portfolio/portfolio-stats';
import { PortfolioTable } from '~/components/portfolio/portfolio-table';
import { getPublicProfile, getPositions, getClosedPositions, getUserTrades, truncateMiddle, cn, formatCurrency, formatDate, type UserTrade } from '~/utils/utils';
import { Button } from '~/components/ui/button';
import { Wallet, ShieldCheck, Calendar, ExternalLink, Loader2, Search } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTradingWallet } from '~/hooks/use-trading-wallet';
import { useClaimRewards } from '~/hooks/use-claim-rewards';
import { useToast } from '~/hooks/use-toast';

export default function PortfolioPage() {
    const { address: connectedAddress, isConnected } = useAccount();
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
    const [activePositions, setActivePositions] = useState<any[]>([]);
    const [closedPositions, setClosedPositions] = useState<any[]>([]);
    const [trades, setTrades] = useState<UserTrade[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [isSyncingClaim, setIsSyncingClaim] = useState(false);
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

    const { claim, isClaiming } = useClaimRewards();
    const { toast } = useToast();

    // Move normalization logic to component level so it can be reused in polling
    const normalizeAllData = useCallback((activeRaw: any[], closedRaw: any[], tradesRaw: any[], localWins: Set<string> = new Set()) => {
        const tradeMap: Record<string, { size: number, totalPaid: number, outcome: string, title: string, endDate: any, isRedeemed: boolean, conditionId: string }> = {};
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

        const normalize = (pos: any) => {
            const key = pos.conditionId || pos.slug || pos.title;
            const tradeInfo = key ? tradeMap[key] : null;
            const rawSize = pos.size || pos.originalSize || pos.initialSize || pos.amount || tradeInfo?.size || 0;
            const size = Number(rawSize) || 0;
            const rawAvgPrice = pos.avgPrice || pos.entryPrice || (tradeInfo && tradeInfo.size > 0 ? (tradeInfo.totalPaid / tradeInfo.size) : 0);
            const avgPrice = Number(rawAvgPrice) || 0;
            const rawCurPrice = Number(pos.curPrice ?? pos.currentPrice);
            const curPrice = Number.isFinite(rawCurPrice) ? rawCurPrice : 0;

            const isResolved = curPrice <= 0.01 || curPrice >= 0.99;
            const isNoSide = (pos.outcome || '').toLowerCase() === 'no' || (pos.outcome || '').toLowerCase() === 'down';
            const lowTitle = (pos.title || '').toLowerCase();
            const isDirectional = /up\s+or\s+down/i.test(lowTitle) || /(\d+\s*min|1\s*day|hourly|\d+\s*hour)/i.test(lowTitle);

            // Calculation logic
            let cashPnl = 0;
            let status = pos.status || 'OPEN';

            // Special case: If we know it was redeemed from history, it's a WIN regardless of what the positions API says
            if (tradeInfo?.isRedeemed) {
                const totalReturn = size; // Payout is $1 per share
                const totalCost = tradeInfo.totalPaid;
                cashPnl = totalReturn - totalCost;
                status = 'WIN';
            } else if (isResolved || pos.cashPnl !== undefined) {
                // If the API provides a resolved P&L, use it as baseline
                cashPnl = Number(pos.cashPnl ?? pos.realizedPnl ?? 0);
                if (cashPnl === 0 && isResolved && size > 0) {
                    // Fallback calc if API says 0 but it's resolved
                    const settlementPrice = curPrice > 0.5 ? 1 : 0;
                    if (isDirectional && isNoSide) {
                        // For DOWN, settlement 0 is a win (price didn't go up)
                        cashPnl = (settlementPrice === 0) ? (size - (size * avgPrice)) : -(size * avgPrice);
                    } else {
                        cashPnl = (settlementPrice === 1) ? (size - (size * avgPrice)) : -(size * avgPrice);
                    }
                }
            } else {
                // ACTIVE trade: ALWAYS use live price-based calculation for visual accuracy
                if (isDirectional && isNoSide) {
                    cashPnl = (avgPrice - curPrice) * size;
                } else {
                    cashPnl = (curPrice - avgPrice) * size;
                }
            }

            let percentPnl = Number(pos.percentPnl);
            const costBasis = (isDirectional && isNoSide && avgPrice < 1) ? (1 - avgPrice) : avgPrice;
            if (avgPrice > 0 && size > 0) {
                percentPnl = (cashPnl / (size * (costBasis || 1))) * 100;
            }

            // DATE FIX: Extract from title to prevent "May 11" errors for "May 12" intervals.
            let endDate = pos.endDate || '';
            const titleStr = pos.title || '';
            if (titleStr) {
                const dateMatch = titleStr.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/i);
                if (dateMatch) {
                    // Force mid-day UTC to ensure timezone shifts don't push it back to the previous day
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
                redeemableAmount: Number(pos.redeemableAmount ?? pos.currentValue ?? 0),
                redeemable: Boolean(pos.redeemable || pos.claimable || Number(pos.redeemableAmount) > 0 || Number(pos.currentValue) > 0),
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
            const isResolved = p.curPrice <= 0.01 || p.curPrice >= 0.99;
            if (isResolved) {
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
                if (info.isRedeemed) {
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
                const [prof, active, closed, userTrades] = await Promise.all([
                    getPublicProfile(address),
                    getPositions(address),
                    getClosedPositions(address),
                    getUserTrades(address, { limit: 200 }),
                ]);

                const { active: nActive, closed: nClosed } = normalizeAllData(active || [], closed || [], userTrades || [], locallyClaimedConditions);

                // Filter active list: hide resolved positions unless they have a claimable payout
                const filteredActive = nActive.filter(p => {
                    const isResolved = p.curPrice <= 0.01 || p.curPrice >= 0.99;
                    if (!isResolved) return true;

                    // If resolved, only keep it if it's a win AND hasn't been claimed yet
                    // (Redeemable means there's money to pick up)
                    const isWin = p.cashPnl > 0 || p.status === 'WIN';
                    const isRedeemable = p.redeemable && p.redeemableAmount > 0;
                    const notClaimedLocally = !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase());

                    return isWin && isRedeemable && notClaimedLocally;
                });

                setActivePositions(filteredActive);
                setClosedPositions(nClosed);
                setTrades(userTrades || []);
                setProfile(prof);
            } catch (error) {
                console.error("Error fetching portfolio data:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [address, normalizeAllData]);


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

    // Check for redeemable rewards
    const redeemableValue = activePositions
        .filter(p => p.redeemable && !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase()))
        .reduce((acc, p) => acc + Number(p.redeemableAmount ?? p.currentValue ?? 0), 0);
    const hasRewards = redeemableValue > 0;
    const redeemablePositions = activePositions
        .filter(p => p.redeemable && !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase()))
        .map(p => ({
            conditionId: p.conditionId,
            outcomeIndex: Number(p.outcomeIndex) || 0,
            size: Number(p.size) || 0,
            negativeRisk: !!p.negativeRisk,
        }));

    const handleClaim = async () => {
        if (!hasRewards || isClaiming || isSyncingClaim) return;
        try {
            const result = await claim(redeemablePositions, { autoWithdrawToEoa: true });
            const payoutDetected = !!result && (
                BigInt(result.detectedPayout.pusd || '0') > 0n ||
                BigInt(result.detectedPayout.usdce || '0') > 0n
            );

            if (result?.txHashes?.length) {
                setLocallyClaimedConditions((prev) => {
                    const next = new Set(prev);
                    const savedWins = JSON.parse(localStorage.getItem('pm_claimed_wins') || '[]');
                    for (const p of redeemablePositions) {
                        const cid = String(p.conditionId || '').toLowerCase();
                        next.add(cid);
                        if (!savedWins.includes(cid)) savedWins.push(cid);
                    }
                    localStorage.setItem('pm_claimed_wins', JSON.stringify(savedWins));
                    return next;
                });
            }

            toast({
                title: 'Rewards claimed',
                description: result?.withdrawTxHashes?.length
                    ? `${result.txHashes.length} claim tx + ${result.withdrawTxHashes.length} payout tx submitted to your connected wallet.`
                    : result?.autoWithdrawError && result?.txHashes?.length
                        ? `${result.txHashes.length} claim tx confirmed, but auto-transfer failed. Use Withdraw in Deposit dialog.`
                        : result?.txHashes?.length
                            ? payoutDetected
                                ? `${result.txHashes.length} claim tx submitted. Payout detected but transfer not yet submitted; retry Claim once.`
                                : `${result.txHashes.length} claim tx submitted. No immediate payout delta detected.`
                            : 'Redemption complete',
            });

            // Indexers can lag for a few seconds after confirmation. Keep the
            // button in a syncing state and poll until rewards clear.
            setIsSyncingClaim(true);
            if (address) {
                for (let i = 0; i < 6; i++) {
                    const [active, closed] = await Promise.all([
                        getPositions(address),
                        getClosedPositions(address),
                    ]);

                    const { active: nActive, closed: nClosed } = normalizeAllData(active || [], closed || [], trades, locallyClaimedConditions);
                    const filteredActive = nActive.filter(p => {
                        const isResolved = p.curPrice <= 0.01 || p.curPrice >= 0.99;
                        if (!isResolved) return true;
                        const isWin = p.cashPnl > 0 || p.status === 'WIN';
                        const isRedeemable = p.redeemable && p.redeemableAmount > 0;
                        const notClaimedLocally = !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase());
                        return isWin && isRedeemable && notClaimedLocally;
                    });

                    setActivePositions(filteredActive);
                    setClosedPositions(nClosed);

                    const remaining = filteredActive
                        .filter((p: any) => p.redeemable)
                        .reduce((acc: number, p: any) => acc + Number(p.size), 0);
                    if (remaining <= 0) break;
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                }
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            toast({
                title: 'Claim failed',
                description: msg.length > 140 ? msg.slice(0, 140) + '…' : msg,
                variant: 'destructive',
            });
        } finally {
            setIsSyncingClaim(false);
        }
    };

    const handleClaimPosition = async (position: {
        conditionId: string;
        outcomeIndex: number;
        size: number;
        negativeRisk?: boolean;
    }) => {
        if (!position || isClaiming || isSyncingClaim) return;

        try {
            const result = await claim([position], { autoWithdrawToEoa: true });
            const payoutDetected = !!result && (
                BigInt(result.detectedPayout.pusd || '0') > 0n ||
                BigInt(result.detectedPayout.usdce || '0') > 0n
            );

            if (result?.txHashes?.length) {
                setLocallyClaimedConditions((prev) => {
                    const next = new Set(prev);
                    const cid = String(position.conditionId || '').toLowerCase();
                    next.add(cid);

                    const savedWins = JSON.parse(localStorage.getItem('pm_claimed_wins') || '[]');
                    if (!savedWins.includes(cid)) {
                        savedWins.push(cid);
                        localStorage.setItem('pm_claimed_wins', JSON.stringify(savedWins));
                    }

                    return next;
                });
            }

            toast({
                title: 'Reward claimed',
                description: result?.withdrawTxHashes?.length
                    ? `${result.txHashes.length} claim tx + ${result.withdrawTxHashes.length} payout tx submitted to your connected wallet.`
                    : result?.autoWithdrawError && result?.txHashes?.length
                        ? `${result.txHashes.length} claim tx confirmed, but auto-transfer failed. Use Withdraw in Deposit dialog.`
                        : result?.txHashes?.length
                            ? payoutDetected
                                ? `${result.txHashes.length} claim tx submitted. Payout detected but transfer not yet submitted; retry Claim once.`
                                : `${result.txHashes.length} claim tx submitted. No immediate payout delta detected.`
                            : 'Redemption complete',
            });

            setIsSyncingClaim(true);
            if (address) {
                for (let i = 0; i < 6; i++) {
                    const [active, closed] = await Promise.all([
                        getPositions(address),
                        getClosedPositions(address),
                    ]);

                    const { active: nActive, closed: nClosed } = normalizeAllData(active || [], closed || [], trades, locallyClaimedConditions);
                    const filteredActive = nActive.filter(p => {
                        const isResolved = p.curPrice <= 0.01 || p.curPrice >= 0.99;
                        if (!isResolved) return true;
                        const isWin = p.cashPnl > 0 || p.status === 'WIN';
                        const isRedeemable = p.redeemable && p.redeemableAmount > 0;
                        const notClaimedLocally = !locallyClaimedConditions.has(String(p.conditionId || '').toLowerCase());
                        return isWin && isRedeemable && notClaimedLocally;
                    });

                    setActivePositions(filteredActive);
                    setClosedPositions(nClosed);

                    const remaining = filteredActive
                        .filter((p: any) => p.redeemable)
                        .reduce((acc: number, p: any) => acc + Number(p.size), 0);
                    if (remaining <= 0) break;
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                }
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            toast({
                title: 'Claim failed',
                description: msg.length > 140 ? msg.slice(0, 140) + '…' : msg,
                variant: 'destructive',
            });
        } finally {
            setIsSyncingClaim(false);
        }
    };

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
                            <Button
                                disabled={!hasRewards || isClaiming || isSyncingClaim}
                                onClick={handleClaim}
                                className={cn(
                                    "flex-1 md:flex-none rounded-xl font-bold h-11 px-8 transition-all active:scale-95",
                                    hasRewards ? "bg-surge-purple hover:bg-surge-purple/90 text-white shadow-lg shadow-surge-purple/20" : "bg-muted/20 text-muted-foreground border border-border/50"
                                )}
                            >
                                {isClaiming ? (
                                    <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Claiming…</span>
                                ) : isSyncingClaim ? (
                                    <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Syncing…</span>
                                ) : hasRewards ? 'Claim Rewards' : 'No Rewards'}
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
                    trades={trades}
                    onClaimPosition={handleClaimPosition}
                    isClaiming={isClaiming || isSyncingClaim}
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