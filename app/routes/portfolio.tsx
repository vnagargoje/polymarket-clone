import { useState, useEffect } from 'react';
import { useAccount } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useSearchParams } from 'react-router';
import { PortfolioStats } from '~/components/portfolio/portfolio-stats';
import { PortfolioTable } from '~/components/portfolio/portfolio-table';
import { getPublicProfile, getPositions, getClosedPositions, truncateMiddle, cn, formatCurrency, formatDate } from '~/utils/utils';
import { Button } from '~/components/ui/button';
import { Wallet, ShieldCheck, Calendar, ExternalLink, Loader2, Search } from 'lucide-react';
import { motion } from 'framer-motion';

export default function PortfolioPage() {
    const { address: connectedAddress, isConnected } = useAccount();
    const [searchParams, setSearchParams] = useSearchParams();
    const { openConnectModal } = useConnectModal();
    
    // Use address from URL if present, otherwise use connected wallet
    const address = searchParams.get('address') || connectedAddress;
    const isOwnProfile = !!connectedAddress && address === connectedAddress;

    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [activePositions, setActivePositions] = useState<any[]>([]);
    const [closedPositions, setClosedPositions] = useState<any[]>([]);
    const [searchInput, setSearchInput] = useState('');

    useEffect(() => {
        async function fetchData() {
            if (!address) {
                setLoading(false);
                return;
            }

            setLoading(true);
            try {
                const [prof, active, closed] = await Promise.all([
                    getPublicProfile(address),
                    getPositions(address),
                    getClosedPositions(address)
                ]);

                setProfile(prof);
                setActivePositions(active || []);
                setClosedPositions(closed || []);
            } catch (error) {
                console.error("Error fetching portfolio data:", error);
            } finally {
                setLoading(false);
            }
        }

        fetchData();
    }, [address]);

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
    const totalPnL = closedPositions.reduce((acc, pos) => acc + (Number(pos.realizedPnl) || 0), 0);
    const totalClosed = closedPositions.length;
    const wins = closedPositions.filter(pos => (Number(pos.realizedPnl) || 0) > 0).length;
    const winRate = totalClosed > 0 ? (wins / totalClosed) * 100 : 0;
    const avgWinnings = wins > 0 ? closedPositions.filter(pos => (Number(pos.realizedPnl) || 0) > 0).reduce((acc, pos) => acc + Number(pos.realizedPnl), 0) / wins : 0;
    const percentPnL = totalInvested > 0 ? (unrealizedPnL / totalInvested) * 100 : 0;
    
    // Check for redeemable rewards
    const redeemableValue = activePositions.filter(p => p.redeemable).reduce((acc, p) => acc + Number(p.size), 0);
    const hasRewards = redeemableValue > 0;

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
                                disabled={!hasRewards}
                                className={cn(
                                    "flex-1 md:flex-none rounded-xl font-bold h-11 px-8 transition-all active:scale-95",
                                    hasRewards ? "bg-surge-purple hover:bg-surge-purple/90 text-white shadow-lg shadow-surge-purple/20" : "bg-muted/20 text-muted-foreground border border-border/50"
                                )}
                            >
                                {hasRewards ? `Claim ${formatCurrency(redeemableValue)}` : 'No Rewards'}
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
                recentResults={closedPositions.slice(0, 5).map(p => (Number(p.realizedPnl) || 0) > 0)}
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
