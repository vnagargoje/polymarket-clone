import { useQuery } from '@tanstack/react-query';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { getMarket, getMarketOutcomes } from '~/services/api/markets';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { Skeleton } from '~/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { AlertCircle, TrendingUp, Clock, ChevronDown, Info, Activity as ActivityIcon } from 'lucide-react';
import { cn } from '~/utils/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { MarketChart } from '~/components/market/market-chart';
import { MultiOutcomeChart, OUTCOME_COLORS, IntervalBar } from '~/components/market/multi-outcome-chart';
import type { OutcomeSeries, ChartInterval } from '~/components/market/multi-outcome-chart';
import { OrderBook } from '~/components/market/order-book';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';
import { useStore } from '~/stores/useStore';
import { EnableTradingModal } from '~/components/Modals/EnableTradingModal';
import { TermsModal } from '~/components/Modals/TermsModal';
import { toast } from '~/hooks/use-toast';
import { CategoryBar } from '~/components/layout/category-bar';
import { CommentSection } from '~/components/market/comment-section';

export default function MarketPage() {
    const { id } = useParams<{ id: string }>();
    const marketId = id as string;



    const [searchParams] = useSearchParams();
    const urlOutcomeId = searchParams.get('outcomeId');
    const urlSide = searchParams.get('side')?.toUpperCase() as 'YES' | 'NO' | null;

    // Local State for Interaction
    const [selectedOutcomeId, setSelectedOutcomeId] = useState<string | null>(urlOutcomeId);
    const [tradeType, setTradeType] = useState<'BUY' | 'SELL'>('BUY');
    const [side, setSide] = useState<'YES' | 'NO'>(urlSide || 'YES');
    const [shares, setShares] = useState<string>('');
    const [limitPrice, setLimitPrice] = useState<string>('');
    const [expiration, setExpiration] = useState(false);
    const [expirationType, setExpirationType] = useState('5m');
    const [showExpirationMenu, setShowExpirationMenu] = useState(false);
    const [orderType, setOrderType] = useState<'Limit' | 'Market'>('Limit');
    const [showOrderTypeMenu, setShowOrderTypeMenu] = useState(false);
    const [marketAmount, setMarketAmount] = useState<string>('');
    const [isEnableTradingModalOpen, setIsEnableTradingModalOpen] = useState(false);
    const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);

    // Order Book tabs — keep side in sync with trade panel
    const [activeTab, setActiveTab] = useState<'orderbook' | 'graph' | 'resolution'>('orderbook');
    const [orderBookSide, setOrderBookSide] = useState<'YES' | 'NO'>('YES');
    // Dedicated state for which outcome's order book to show (independent of trade panel activeOutcome)
    const [orderBookOutcomeId, setOrderBookOutcomeId] = useState<string | null>(null);

    const [isOutcomesExpanded, setIsOutcomesExpanded] = useState(false);

    // Chart interval — lifted here so the footer row can render filter buttons
    const [chartInterval, setChartInterval] = useState<ChartInterval>('all');

    // Sticky Shrinking Header State
    const [isCompactHeader, setIsCompactHeader] = useState(false);

    useEffect(() => {
        const handleScroll = () => {
            if (window.scrollY > 150) {
                setIsCompactHeader(true);
            } else {
                setIsCompactHeader(false);
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Sync order book side whenever trade panel side changes
    useEffect(() => {
        setOrderBookSide(side);
    }, [side]);

    const {
        data: market,
        isLoading: isMarketLoading,
    } = useQuery({
        queryKey: ['market', marketId],
        queryFn: () => getMarket(marketId),
        enabled: !!marketId,
        staleTime: 60000, // Market info doesn't change often
    });

    const {
        data: outcomes,
    } = useQuery({
        queryKey: ['outcomes', marketId],
        queryFn: () => getMarketOutcomes(marketId),
        enabled: !!market,
        staleTime: 60000, // Outcome structure doesn't change
    });

    // Live WebSocket prices for all outcomes
    const livePrices = useRealTimePrices(market?.clobTokenIds || []);
    const isLivePricesLoading = false; // WebSocket hook is self-managing

    // Countdown Timer for Short-duration Markets
    const [timeLeft, setTimeLeft] = useState<string>('');
    useEffect(() => {
        if (!market?.endDate) return;
        const updateTimer = () => {
            const now = new Date();
            const end = new Date(market.endDate);
            const diff = end.getTime() - now.getTime();
            if (diff <= 0) {
                setTimeLeft('Ended');
            } else {
                const hours = Math.floor(diff / (1000 * 60 * 60));
                const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
                const seconds = Math.floor((diff % (1000 * 60)) / 1000);
                if (hours > 0) {
                    setTimeLeft(`${hours}h ${minutes}m ${seconds}s remaining`);
                } else {
                    setTimeLeft(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')} remaining`);
                }
            }
        };
        updateTimer();
        const timer = setInterval(updateTimer, 1000);
        return () => clearInterval(timer);
    }, [market?.endDate]);

    const { trading } = useStore();

    const handleTradeClick = () => {
        // 1. Check Terms
        if (!trading.isTermsAccepted) {
            setIsTermsModalOpen(true);
            return;
        }

        // 2. Check Enabling
        if (!trading.isProxyDeployed || !trading.isApiEnabled || !trading.isTokensApproved) {
            setIsEnableTradingModalOpen(true);
            return;
        }

        // 3. Trade Execution
        toast({
            title: "Trade Submitted",
            description: `Placing ${tradeType} ${side} order for ${orderType === 'Limit' ? shares : marketAmount} shares...`,
        });
    };


    // Merge live prices with outcomes
    const outcomesWithLivePrices = useMemo(() => {


        return outcomes?.map((outcome) => {
            // Only use live prices if they're loaded and available
            const livePrice = !isLivePricesLoading && livePrices && outcome.clobTokenId && outcome.clobTokenId !== '_timestamp'
                ? (livePrices as any)[outcome.clobTokenId]
                : undefined;

            return {
                ...outcome,
                // Only use live price if valid number (not null/undefined)
                price: (livePrice !== undefined && livePrice !== null) ? livePrice : outcome.price
            };
        });
    }, [outcomes, livePrices, isLivePricesLoading]);


    // When the selected market or outcome changes (like clicking an item from the main list)
    // We update the limit price. BUT we don't aggressively overwrite it if they are just toggling YES/NO
    // or BUY/SELL from the trade panel itself.
    // We keep track of the LAST selected outcome to know if we crossed rows.
    const [prevSelectedId, setPrevSelectedId] = useState<string | null>(null);

    useEffect(() => {
        if (outcomesWithLivePrices && outcomesWithLivePrices.length > 0) {
            // Replicate the exact sort order used for rendering the list
            const sortedList = [...outcomesWithLivePrices].sort((a, b) => (b.price || 0) - (a.price || 0));
            const isBinaryEnv = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');

            // The top outcome on the screen is the first item in the sorted list
            const defaultOutcome = isBinaryEnv
                ? sortedList.find(o => o.name === 'Yes') || sortedList[0]
                : sortedList[0];

            // If nothing selected at all yet, populate initial default
            if (!selectedOutcomeId) {
                setSelectedOutcomeId(defaultOutcome.id);
                setPrevSelectedId(defaultOutcome.id);
                const p = defaultOutcome.price || 0;
                const baseP = side === 'YES' ? p : (1 - p);
                setLimitPrice(baseP.toFixed(3));
            }
            // Logic for when we have an incoming outcomeId from URL but prices carry in late
            else if (selectedOutcomeId && !prevSelectedId) {
                setPrevSelectedId(selectedOutcomeId);
                const current = outcomesWithLivePrices.find(o => o.id === selectedOutcomeId);
                if (current) {
                    const p = side === 'YES' ? current.price : (1 - current.price);
                    setLimitPrice(p.toFixed(3));
                }
            }
            // If the user actually changed the row they clicked in the list (e.g. from Outcome A to Outcome B)
            else if (selectedOutcomeId !== prevSelectedId) {
                setPrevSelectedId(selectedOutcomeId);
                const current = isBinaryEnv
                    ? sortedList.find(o => o.name === 'Yes') || sortedList.find(o => o.id === selectedOutcomeId)
                    : sortedList.find(o => o.id === selectedOutcomeId);

                if (current) {
                    const p = side === 'YES' ? current.price : (1 - current.price);
                    setLimitPrice(p.toFixed(3));
                }
            }
        }
    }, [outcomesWithLivePrices, selectedOutcomeId, side, tradeType, outcomes, prevSelectedId]);

    // Outcomes for the top multi-line chart (top 5, same color order as legend dots)
    const chartOutcomes: OutcomeSeries[] = useMemo(() => {
        if (!outcomesWithLivePrices) return [];
        const isBin = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');
        return outcomesWithLivePrices
            .filter(o => {
                if (isBin && o.name === 'No') return false;
                if (o.name === 'Other') return false;
                if (o.name.startsWith('Person ')) return false;
                return !!o.clobTokenId;
            })
            .sort((a, b) => (b.price || 0) - (a.price || 0))
            .slice(0, 4)
            .map((o, i) => ({
                id: o.id,
                name: (isBin && o.name === 'Yes') ? (market?.title ?? 'Yes') : o.name,
                clobTokenId: o.clobTokenId!,
                color: OUTCOME_COLORS[i] ?? '#6baaf5',
                currentPrice: o.price,
            }));
    }, [outcomesWithLivePrices, outcomes, market]);

    // Force activeOutcome to Yes if binary, else use selected / first
    const isBinaryMain = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');

    const activeOutcome = isBinaryMain
        ? outcomesWithLivePrices?.find((o: any) => o.name === 'Yes') || outcomesWithLivePrices?.[0]
        : outcomesWithLivePrices?.find((o: any) => o.id === selectedOutcomeId) || outcomesWithLivePrices?.[0];

    const baseYesPrice = activeOutcome?.price || 0;
    const baseNoPrice = 1 - baseYesPrice;

    const yesPrice = baseYesPrice;
    const noPrice = baseNoPrice;

    // Derived display title
    const displayTitle = (activeOutcome?.name === 'Yes' || activeOutcome?.name === 'No') && market?.title
        ? market.title
        : (activeOutcome?.name || "Select Outcome");



    const displayPrice = side === 'YES' ? yesPrice : noPrice;
    const shareCount = parseFloat(shares) || 0;
    const priceValue = parseFloat(limitPrice) || displayPrice;

    // Calculations
    const totalCost = shareCount * priceValue;
    const maxPayout = shareCount * 1; // Assuming $1 payout per share
    const potentialReturn = maxPayout - totalCost;
    const returnPercentage = totalCost > 0 ? (potentialReturn / totalCost) * 100 : 0;

    if (isMarketLoading) {
        return <MarketDetailsSkeleton />;
    }

    if (!market) {
        return (
            <div className="container py-10">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>
                        Failed to load market details. Please try again later.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#0d0e12]">
            <CategoryBar />
            <main className="container max-w-screen-xl mx-auto py-8 px-4 md:px-6 lg:px-8 relative">

                {/* Separate Fixed Sticky Header for smooth scrolling transition */}
                <div
                    className={`fixed top-[122px] left-0 right-0 z-50 pointer-events-none transition-all duration-300 ease-in-out ${isCompactHeader ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-4"
                        }`}
                >
                    <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 flex gap-8">
                        {/* Left Column Background applied here */}
                        <div className="flex-1 min-w-0 flex items-center gap-3 bg-background/95 backdrop-blur-md border-b border-[#2D2D2D]/50 shadow-sm pointer-events-auto py-3 px-4 md:px-0 -mx-4 md:mx-0">
                            {market.image && (
                                <img src={market.image} alt={market.title} className="w-8 h-8 rounded-md object-cover flex-shrink-0" />
                            )}
                            <h1 className="font-bold text-[#e1e4e8] text-[16px] truncate leading-tight">
                                {market.title}
                            </h1>
                        </div>
                        {/* Transparent Placeholder to skip the right column area */}
                        <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 hidden lg:block" />
                    </div>
                </div>

                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Left Column: Market Info, Chart, Outcomes List */}
                    <div className="flex-1 min-w-0 space-y-8">
                        {/* Standard Normal Header - Static, never changes height */}
                        <div className="flex flex-col gap-4 relative">
                            <div className="flex items-start gap-4">
                                {market.image && (
                                    <img
                                        src={market.image}
                                        alt={market.title}
                                        className="w-16 h-16 rounded-md object-cover flex-shrink-0"
                                    />
                                )}
                                <div className="flex-1 min-w-0">
                                    <h1 className="font-bold leading-tight text-[#e1e4e8] text-2xl md:text-3xl mb-2">
                                        {market.title}
                                    </h1>
                                    {market.category && (
                                        <div className="flex flex-wrap items-center gap-3 text-sm mt-1">
                                            <Badge variant="secondary" className="bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border-0">
                                                {market.category}
                                            </Badge>
                                            {/* {timeLeft && (
                                            <div className="flex items-center gap-1.5 text-blue-400 font-bold bg-blue-500/5 px-2 py-0.5 rounded-md border border-blue-500/20">
                                                <Clock className="w-3.5 h-3.5" />
                                                <span>{timeLeft}</span>
                                            </div>
                                        )} */}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Inline Outcomes Summary */}
                            {chartOutcomes.length > 0 && (
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-2 text-[13px] font-medium text-[#c4c7cc]">
                                    {chartOutcomes.slice(0, 4).map(outcome => {
                                        const percentage = (outcome.currentPrice || 0) * 100;
                                        const displayPercentage = percentage % 1 === 0 ? percentage.toFixed(0) : percentage.toFixed(1);
                                        return (
                                            <div key={outcome.id} className="flex items-center gap-2">
                                                <div
                                                    className="w-[7px] h-[7px] rounded-full shrink-0"
                                                    style={{ backgroundColor: outcome.color }}
                                                />
                                                <span className="text-[#8d949e]">{outcome.name}</span>
                                                <span className="font-bold text-[#e1e4e8]">{displayPercentage}%</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Multi-Outcome Price Chart + Polymarket-style footer */}
                        <div className="space-y-0">
                            {/* Chart fills a fixed height */}
                            <div className="h-[260px]">
                                {chartOutcomes.length > 0 ? (
                                    <MultiOutcomeChart
                                        outcomes={chartOutcomes}
                                        interval={chartInterval}
                                        onIntervalChange={setChartInterval}
                                    />
                                ) : (
                                    <Card className="h-full flex items-center justify-center border-dashed bg-muted/50">
                                        <TrendingUp className="h-10 w-10 opacity-50" />
                                    </Card>
                                )}
                            </div>

                            {/* ── Footer Row: Volume + Date LEFT │ Time Filters RIGHT ── */}
                            <div className="flex items-center justify-between pt-2 pb-1">
                                {/* Left: Volume + Date */}
                                <div className="flex items-center gap-3 text-[12px] font-medium text-[#8d949e]">
                                    <span className="font-bold text-[#c4c7cc]">
                                        ${(market.volume || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })} Vol.
                                    </span>
                                    {market.endDate && (
                                        <>
                                            <span className="text-[#3a3f47]">│</span>
                                            <span className="flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                {new Date(market.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                            </span>
                                        </>
                                    )}
                                </div>

                                {/* Right: Interval filter buttons */}
                                {chartOutcomes.length > 0 && (
                                    <IntervalBar interval={chartInterval} onChange={setChartInterval} />
                                )}
                            </div>
                        </div>
                        {/* Outcomes List (Figma Replacement) */}
                        <div className="rounded-2xl border border-white/5 bg-[#16171d] overflow-hidden shadow-2xl relative">
                            {/* Table Header */}
                            <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between text-[11px] font-black uppercase tracking-[0.15em] text-muted-foreground/60">
                                <span>Option</span>
                                <span className="mr-[220px]">Probability</span>
                            </div>

                            {outcomesWithLivePrices && outcomesWithLivePrices.length > 0 ? (
                                <div className="divide-y divide-white/5">
                                    {outcomesWithLivePrices
                                        .filter((outcome) => {
                                            const isBinary = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');
                                            if (isBinary && outcome.name === 'No') return false;
                                            if (outcome.name.startsWith('Person ')) return false;
                                            if (outcome.name === 'Other') return false;
                                            return true;
                                        })
                                        .sort((a, b) => (b.price || 0) - (a.price || 0)) // Sort by price (highest first)
                                        .slice(0, isOutcomesExpanded ? undefined : 4)
                                        .map((outcome) => {
                                            const isSelected = outcome.id === activeOutcome?.id;
                                            const originalOutcome = outcomes?.find(o => o.id === outcome.id);
                                            const currentPrice = outcome.price || 0;
                                            const originalPrice = originalOutcome?.price || currentPrice;
                                            const priceChange = currentPrice - originalPrice;
                                            const priceChangePercent = originalPrice > 0 ? (priceChange / originalPrice) * 100 : 0;
                                            const isBinaryYes = outcomes?.length === 2 && outcome.name === 'Yes';
                                            const displayName = isBinaryYes ? market?.title || 'Yes' : outcome.name;

                                            return (
                                                <React.Fragment key={outcome.id}>
                                                    <div
                                                        onClick={() => {
                                                            // Toggle: same outcome collapses, different opens new
                                                            if (orderBookOutcomeId === outcome.id) {
                                                                setOrderBookOutcomeId(null);
                                                            } else {
                                                                setOrderBookOutcomeId(outcome.id);
                                                                setSelectedOutcomeId(outcome.id);
                                                            }
                                                        }}
                                                        className={cn(
                                                            "relative px-6 py-5 transition-all duration-300 cursor-pointer group",
                                                            isSelected ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
                                                        )}
                                                    >
                                                        {/* Active Left Border Indicator */}
                                                        {isSelected && (
                                                            <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-surge-purple shadow-[0_0_15px_rgba(147,51,234,0.5)]" />
                                                        )}

                                                        <div className="flex items-center justify-between">
                                                            {/* Left: Image + Name + Volume (Option Column) */}
                                                            <div className="flex items-center gap-4 flex-1 min-w-0">
                                                                {outcome.image ? (
                                                                    <div className="w-10 h-10 bg-white/5 rounded-xl overflow-hidden shrink-0 shadow-lg border border-white/5">
                                                                        <img src={outcome.image} alt={displayName} className="w-full h-full object-cover" />
                                                                    </div>
                                                                ) : (
                                                                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-surge-purple/20 to-surge-blue/20 flex items-center justify-center text-surge-purple text-[13px] font-black shrink-0 border border-surge-purple/20 shadow-inner">
                                                                        {displayName.substring(0, 1).toUpperCase()}
                                                                    </div>
                                                                )}
                                                                <div className="min-w-0">
                                                                    <div className="font-semibold text-[16px] text-foreground tracking-tight truncate leading-tight mb-1 group-hover:text-white transition-colors">
                                                                        {displayName}
                                                                    </div>
                                                                    <div className="text-[12px] text-muted-foreground/60 tracking-wider">
                                                                        ${(originalOutcome?.volume || 0).toLocaleString()} VOL.
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {/* Right Section: Probability + Buy Buttons */}
                                                            <div className="flex items-center gap-12">
                                                                {/* Probability Column */}
                                                                <div className="w-[124px]">
                                                                    <div className="flex items-baseline justify-between mb-0.5">
                                                                        <span className="text-[24px] font-black text-foreground tracking-tighter">
                                                                            {Math.round(currentPrice * 100)}%
                                                                        </span>
                                                                        {priceChangePercent !== 0 && (
                                                                            <div className={cn(
                                                                                "flex items-center gap-0.5 text-[11px] font-black bg-white/[0.03] px-1.5 py-0.5 rounded ml-2",
                                                                                priceChangePercent > 0 ? "text-surge-green" : "text-surge-red"
                                                                            )}>
                                                                                <span className="text-[9px]">{priceChangePercent > 0 ? '▲' : '▼'}</span>
                                                                                {Math.abs(priceChangePercent).toFixed(0)}%
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    {/* Horizontal Progress Bar (Figma) */}
                                                                    <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden flex shadow-inner">
                                                                        <motion.div
                                                                            initial={{ width: 0 }}
                                                                            animate={{ width: `${currentPrice * 100}%` }}
                                                                            transition={{ duration: 1, ease: "easeOut" }}
                                                                            className="h-full bg-surge-purple rounded-full shadow-[0_0_8px_rgba(147,51,234,0.3)]"
                                                                        />
                                                                    </div>
                                                                </div>

                                                                {/* Buy Buttons */}
                                                                <div className="flex gap-2.5 shrink-0">
                                                                    {(() => {
                                                                        const isYesActive = isSelected && side === 'YES';
                                                                        const isNoActive = isSelected && side === 'NO';

                                                                        const commonBtn = "h-11 w-[124px] rounded-xl text-[13px] tracking-wider transition-all duration-300 border flex items-center justify-center";

                                                                        return tradeType === 'BUY' ? (
                                                                            <>
                                                                                <Button
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setOrderBookOutcomeId(outcome.id);
                                                                                        setSide('YES');
                                                                                        setTradeType('BUY');
                                                                                        setLimitPrice(currentPrice.toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isYesActive
                                                                                            ? "bg-surge-green border-surge-green text-[#031A0B] shadow-[0_0_20px_rgba(59,159,98,0.4)]"
                                                                                            : "bg-surge-green/10 border-surge-green/20 text-surge-green hover:bg-surge-green/20"
                                                                                    )}
                                                                                >
                                                                                    Buy Yes {Number((currentPrice * 100).toFixed(1))}¢
                                                                                </Button>
                                                                                <Button
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setOrderBookOutcomeId(outcome.id);
                                                                                        setSide('NO');
                                                                                        setTradeType('BUY');
                                                                                        setLimitPrice((1 - currentPrice).toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isNoActive
                                                                                            ? "bg-surge-red border-surge-red text-white shadow-[0_0_20px_rgba(226,41,63,0.4)]"
                                                                                            : "bg-surge-red/10 border-surge-red/20 text-surge-red hover:bg-surge-red/20"
                                                                                    )}
                                                                                >
                                                                                    Buy No {Number(((1 - currentPrice) * 100).toFixed(1))}¢
                                                                                </Button>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <Button
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setOrderBookOutcomeId(outcome.id);
                                                                                        setSide('YES');
                                                                                        setTradeType('SELL');
                                                                                        setLimitPrice(currentPrice.toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isYesActive
                                                                                            ? "bg-surge-green border-surge-green text-white shadow-[0_0_20px_rgba(59,159,98,0.4)]"
                                                                                            : "bg-surge-green/10 border-surge-green/20 text-surge-green hover:bg-surge-green/20"
                                                                                    )}
                                                                                >
                                                                                    Sell Yes {Number((currentPrice * 100).toFixed(1))}¢
                                                                                </Button>
                                                                                <Button
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setOrderBookOutcomeId(outcome.id);
                                                                                        setSide('NO');
                                                                                        setTradeType('SELL');
                                                                                        setLimitPrice((1 - currentPrice).toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isNoActive
                                                                                            ? "bg-surge-red border-surge-red text-white shadow-[0_0_20px_rgba(226,41,63,0.4)]"
                                                                                            : "bg-surge-red/10 border-surge-red/20 text-surge-red hover:bg-surge-red/20"
                                                                                    )}
                                                                                >
                                                                                    Sell No {Number(((1 - currentPrice) * 100).toFixed(1))}¢
                                                                                </Button>
                                                                            </>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* ── Inline Accordion Order Book (Inside Figma Row) ── */}
                                                        <AnimatePresence initial={false}>
                                                            {orderBookOutcomeId === outcome.id && outcome.clobTokenId && (
                                                                <motion.div
                                                                    key={`ob-${outcome.id}`}
                                                                    initial={{ height: 0, opacity: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1, marginTop: 24 }}
                                                                    exit={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    transition={{ duration: 0.3, ease: 'easeInOut' }}
                                                                    className="overflow-hidden bg-[#1a1b20] rounded-xl border border-white/5"
                                                                >
                                                                    <div className="bg-[#15191d]/50">
                                                                        {/* Tabs row and Segmented Toggle */}
                                                                        <div className="flex items-center justify-between border-b border-white/5 px-4 h-12">
                                                                            <div className="flex items-center gap-6 h-full">
                                                                                {(['orderbook', 'graph', 'resolution'] as const).map(tab => (
                                                                                    <button
                                                                                        key={tab}
                                                                                        onClick={(e) => { e.stopPropagation(); setActiveTab(tab); }}
                                                                                        className={cn(
                                                                                            "h-full px-2 text-[12px] font-black uppercase tracking-widest border-b-2 transition-all relative top-[1px]",
                                                                                            activeTab === tab
                                                                                                ? "border-surge-purple text-white"
                                                                                                : "border-transparent text-muted-foreground/60 hover:text-foreground"
                                                                                        )}
                                                                                    >
                                                                                        {tab === 'orderbook' ? 'Order Book' : tab}
                                                                                    </button>
                                                                                ))}
                                                                            </div>

                                                                            {/* YES / NO Pill Toggle */}
                                                                            {activeTab === 'orderbook' && (
                                                                                <div
                                                                                    className="flex items-center p-1 rounded-lg border border-white/5 bg-white/[0.03]"
                                                                                    onClick={e => e.stopPropagation()}
                                                                                >
                                                                                    <button
                                                                                        onClick={() => setOrderBookSide('YES')}
                                                                                        className={cn(
                                                                                            "text-[10px] font-black px-4 py-1 rounded-md transition-all uppercase tracking-widest",
                                                                                            orderBookSide === 'YES'
                                                                                                ? "bg-surge-green text-white shadow-lg"
                                                                                                : "text-muted-foreground hover:text-foreground"
                                                                                        )}
                                                                                    >
                                                                                        YES
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => setOrderBookSide('NO')}
                                                                                        className={cn(
                                                                                            "text-[10px] font-black px-4 py-1 rounded-md transition-all uppercase tracking-widest",
                                                                                            orderBookSide === 'NO'
                                                                                                ? "bg-surge-red text-white shadow-lg"
                                                                                                : "text-muted-foreground hover:text-foreground"
                                                                                        )}
                                                                                    >
                                                                                        NO
                                                                                    </button>
                                                                                </div>
                                                                            )}
                                                                        </div>

                                                                        {/* Tab content */}
                                                                        <div className="p-4" onClick={e => e.stopPropagation()}>
                                                                            {activeTab === 'orderbook' && (
                                                                                <OrderBook
                                                                                    tokenId={outcome.clobTokenId}
                                                                                    side={orderBookSide}
                                                                                />
                                                                            )}
                                                                            {activeTab === 'graph' && (
                                                                                <div className="py-2" onClick={e => e.stopPropagation()}>
                                                                                    <MarketChart
                                                                                        tokenId={outcome.clobTokenId}
                                                                                        currentPrice={outcome.price}
                                                                                        color="#9333ea"
                                                                                    />
                                                                                </div>
                                                                            )}
                                                                            {activeTab === 'resolution' && (
                                                                                <div className="py-2 text-[#c4c7cc] text-[13px] leading-relaxed">
                                                                                    {market?.resolutionSource && (
                                                                                        <div className="mb-4">
                                                                                            <div className="text-muted-foreground/60 text-[10px] font-black uppercase tracking-widest mb-1.5">Resolution Source</div>
                                                                                            <div className="font-bold bg-white/[0.02] p-3 rounded-lg border border-white/5 break-all text-[12px] text-foreground">
                                                                                                {market.resolutionSource}
                                                                                            </div>
                                                                                        </div>
                                                                                    )}
                                                                                    <div className="text-muted-foreground/60 text-[10px] font-black uppercase tracking-widest mb-1.5">Rules</div>
                                                                                    <div className="whitespace-pre-wrap bg-white/[0.02] p-4 rounded-lg border border-white/5 text-[12px] font-medium leading-relaxed">
                                                                                        {market?.rules || market?.description || "No specific rules provided for this market."}
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                </React.Fragment>
                                            );
                                        })}
                                </div>
                            ) : (
                                <div className="text-center text-muted-foreground/60 py-12 flex flex-col items-center gap-3">
                                    <ActivityIcon className="w-8 h-8 opacity-20" />
                                    <span className="text-[13px] font-bold">Loading outcomes...</span>
                                </div>
                            )}

                            {(() => {
                                const allFiltered = outcomesWithLivePrices?.filter(o => {
                                    const isBinary = outcomes?.length === 2 && !!outcomes?.find(ob => ob.name === 'Yes');
                                    if (isBinary && o.name === 'No') return false;
                                    if (o.name.startsWith('Person ')) return false;
                                    if (o.name === 'Other') return false;
                                    return true;
                                }) || [];

                                if (allFiltered.length <= 4) return null;

                                return (
                                    <div
                                        className="px-6 py-4 bg-white/[0.01] border-t border-white/5 flex items-center justify-between group/more cursor-pointer"
                                        onClick={() => setIsOutcomesExpanded(!isOutcomesExpanded)}
                                    >
                                        <button className="flex items-center gap-2 text-[13px] font-bold text-muted-foreground group-hover/more:text-foreground transition-colors">
                                            <ChevronDown className={cn("w-4 h-4 transition-transform", isOutcomesExpanded ? "rotate-180" : "group-hover/more:rotate-[-5deg]")} />
                                            {isOutcomesExpanded ? 'View less' : `View more (${allFiltered.length - 4})`}
                                        </button>
                                    </div>
                                );
                            })()}

                            {/* View Resolved Footer (Figma) */}
                            {/* <div className="px-6 py-4 bg-white/[0.01] border-t border-white/5 flex items-center justify-between group/footer cursor-pointer">
                                <button className="flex items-center gap-2 text-[13px] font-bold text-muted-foreground group-hover/footer:text-foreground transition-colors">
                                    <ChevronDown className="w-4 h-4 transition-transform group-hover/footer:rotate-[-5deg]" />
                                    View resolved (1)
                                </button>
                            </div> */}
                        </div>

                        {/* Comment Section (Tabs for Comments, Holders, Positions, Activity) */}
                        <CommentSection
                            marketId={market.id}
                            eventId={market.eventId || market.id}
                            commentCount={market.commentCount}
                            liquidity={market.liquidity}
                        />
                    </div>

                    {/* Right Column: Dynamic Trade Panel */}
                    <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 space-y-6">
                        <Card className="sticky top-[138px] border-[#2D2D2D] shadow-2xl bg-[#1e2025] text-white overflow-hidden rounded-[16px]">
                            <div className="p-4 bg-[#1a1b20]">
                                <div className="flex items-center gap-3">
                                    {activeOutcome && (
                                        <div className="w-10 h-10 bg-white rounded-md overflow-hidden flex items-center justify-center relative shrink-0">
                                            {activeOutcome.image ? (
                                                <img
                                                    src={activeOutcome.image}
                                                    alt={activeOutcome.name}
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white text-xs font-bold rounded">
                                                    {activeOutcome.name.substring(0, 1).toUpperCase()}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <span className="font-bold text-[17px]">{displayTitle}</span>
                                </div>
                            </div>

                            <div className="px-4 pt-3 pb-0 space-y-3 bg-[#1a1b20]">
                                {/* Buy / Sell / Limit nav */}
                                <div className="flex items-center justify-between border-b-2 border-[#2D2D2D]">
                                    <div className="flex items-center gap-5">
                                        <button
                                            className={`pb-2 text-[16px] font-semibold border-b-2 transition-colors duration-200 relative top-[2px] ${tradeType === 'BUY' ? 'border-white text-white' : 'border-transparent text-[#6e747e] hover:text-gray-300'}`}
                                            onClick={() => setTradeType('BUY')}
                                        >
                                            Buy
                                        </button>
                                        <button
                                            className={`pb-2 text-[16px] font-semibold border-b-2 transition-colors duration-200 relative top-[2px] ${tradeType === 'SELL' ? 'border-white text-white' : 'border-transparent text-[#6e747e] hover:text-gray-300'}`}
                                            onClick={() => setTradeType('SELL')}
                                        >
                                            Sell
                                        </button>
                                    </div>
                                    <div className="relative z-50">
                                        <button
                                            className="pb-2 text-[14px] font-semibold text-white flex items-center gap-1 transition-colors relative top-[2px]"
                                            onClick={() => setShowOrderTypeMenu(!showOrderTypeMenu)}
                                        >
                                            {orderType}
                                            <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${showOrderTypeMenu ? 'rotate-180' : ''}`} />
                                        </button>
                                        <AnimatePresence>
                                            {showOrderTypeMenu && (
                                                <motion.div
                                                    initial={{ opacity: 0, scale: 0.95 }}
                                                    animate={{ opacity: 1, scale: 1 }}
                                                    exit={{ opacity: 0, scale: 0.95 }}
                                                    transition={{ duration: 0.1 }}
                                                    className="absolute top-10 right-0 w-[140px] bg-[#1a1b20] border border-[#2D2D2D] rounded-[10px] shadow-2xl py-2 z-50 origin-top-right flex flex-col"
                                                >
                                                    <div
                                                        className="px-4 py-2 font-bold text-[14px] text-white hover:bg-[#2c3036] cursor-pointer"
                                                        onClick={() => { setOrderType('Market'); setShowOrderTypeMenu(false); }}
                                                    >
                                                        Market
                                                    </div>
                                                    <div
                                                        className="px-4 py-2 font-bold text-[14px] text-white hover:bg-[#2c3036] cursor-pointer"
                                                        onClick={() => { setOrderType('Limit'); setShowOrderTypeMenu(false); }}
                                                    >
                                                        Limit
                                                    </div>
                                                    <div className="border-t border-[#2D2D2D] my-1 mx-2"></div>
                                                    <div className="px-4 py-2 font-bold text-[14px] text-[#6e747e] cursor-not-allowed flex items-center justify-between">
                                                        More
                                                        <ChevronDown className="w-4 h-4 -rotate-90 text-[#6e747e]" />
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                </div>

                                {/* Price Toggles */}
                                <div className="grid grid-cols-2 gap-2 pb-1 pt-1">
                                    <button
                                        onClick={() => setSide('YES')}
                                        className={`flex items-center justify-center py-[10px] rounded-[8px] font-bold text-[15px] transition-all ${side === 'YES' ? 'bg-[#3b9f62] hover:bg-[#348c56] text-white' : 'bg-[#2a2e33] hover:bg-[#32363b] text-[#6e747e]'}`}
                                    >
                                        Yes <span className={`ml-1.5 ${side === 'YES' ? 'text-white' : 'text-[#6e747e]'}`}>{Number((yesPrice * 100).toFixed(1))}¢</span>
                                    </button>
                                    <button
                                        onClick={() => setSide('NO')}
                                        className={`flex items-center justify-center py-[10px] rounded-[8px] font-bold text-[15px] transition-all ${side === 'NO' ? 'bg-[#e2293f] hover:bg-[#c92438] text-white' : 'bg-[#2a2e33] hover:bg-[#32363b] text-[#6e747e]'}`}
                                    >
                                        No <span className={`ml-1.5 ${side === 'NO' ? 'text-white' : 'text-[#6e747e]'}`}>{Number((noPrice * 100).toFixed(1))}¢</span>
                                    </button>
                                </div>

                                {/* Inputs */}
                                {orderType === 'Limit' ? (
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[14.5px] font-bold text-[#e1e4e8]">Limit Price</span>
                                            <div className="flex items-center border border-[#2D2D2D] rounded-[8px] bg-[#1a1b20] hover:border-gray-500 transition-colors h-[40px] w-[160px]">
                                                <button className="text-gray-400 hover:text-white px-3 font-normal text-xl pb-1" onClick={() => {
                                                    const currentCents = parseFloat(limitPrice || '0') * 100;
                                                    const newCents = Math.max(0, currentCents - 0.1);
                                                    setLimitPrice((newCents / 100).toFixed(3));
                                                }}>&minus;</button>
                                                <input
                                                    type="text"
                                                    className="flex-1 bg-transparent text-center font-bold text-[15px] text-[#5d636b] focus:outline-none w-full"
                                                    value={`${(parseFloat(limitPrice || '0') * 100).toFixed(1)}¢`}
                                                    onChange={(e) => {
                                                        const rawVal = e.target.value.replace('¢', '');
                                                        if (rawVal.endsWith('.')) {
                                                            // Prevent losing focus state or modifying just from dot
                                                            return;
                                                        }
                                                        const cents = parseFloat(rawVal) || 0;
                                                        setLimitPrice((cents / 100).toFixed(3));
                                                    }}
                                                />
                                                <button className="text-gray-400 hover:text-white px-3 font-normal text-xl pb-1" onClick={() => {
                                                    const currentCents = parseFloat(limitPrice || '0') * 100;
                                                    const newCents = Math.min(100, currentCents + 0.1);
                                                    setLimitPrice((newCents / 100).toFixed(3));
                                                }}>+</button>
                                            </div>
                                        </div>

                                        <div className="pt-0.5">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-[14.5px] font-bold text-[#e1e4e8]">Shares</span>
                                                <div className={`flex items-center border border-[#2D2D2D] hover:border-[#0094FF] transition-colors rounded-[8px] bg-[#1a1b20] h-[40px] w-[160px] px-3`}>
                                                    <input
                                                        type="text"
                                                        className="flex-1 bg-transparent font-bold text-[15px] text-right text-gray-400 focus:outline-none w-full placeholder:text-gray-600"
                                                        placeholder="0"
                                                        value={shares}
                                                        onChange={(e) => setShares(e.target.value)}
                                                    />
                                                </div>
                                            </div>

                                            <div className="flex justify-end gap-[8px] pr-0">
                                                {tradeType === 'BUY' ? (
                                                    ['-100', '-10', '+10', '+100'].map(val => (
                                                        <button
                                                            key={val}
                                                            onClick={() => {
                                                                const current = parseInt(shares || '0');
                                                                const change = parseInt(val);
                                                                setShares(Math.max(0, current + change).toString());
                                                            }}
                                                            className="text-[12.5px] font-bold px-[10px] py-[5px] rounded-[6px] bg-[#22252a] hover:bg-[#2c3036] text-[#b0b3b8] transition-colors"
                                                        >
                                                            {val}
                                                        </button>
                                                    ))
                                                ) : (
                                                    ['25%', '50%', 'Max'].map(val => (
                                                        <button
                                                            key={val}
                                                            onClick={() => {
                                                                if (val === 'Max') setShares('100');
                                                                else if (val === '50%') setShares('50');
                                                                else setShares('25');
                                                            }}
                                                            className="text-[12.5px] font-bold px-[10px] py-[5px] rounded-[6px] bg-[#22252a] hover:bg-[#2c3036] text-[#b0b3b8] transition-colors"
                                                        >
                                                            {val}
                                                        </button>
                                                    ))
                                                )}
                                            </div>
                                        </div>

                                        {/* Expiration Toggle */}
                                        <div className="space-y-2 pt-[5px]">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[14px] font-bold text-[#6e747e]">Set Expiration</span>
                                                <div
                                                    className={`w-[40px] h-[22px] rounded-full relative cursor-pointer flex items-center transition-colors ${expiration ? 'bg-[#0094FF]' : 'bg-[#3a3f47]'}`}
                                                    onClick={() => setExpiration(!expiration)}
                                                >
                                                    <div className={`w-[18px] h-[18px] bg-white rounded-full absolute shadow-sm transition-all ${expiration ? 'right-[2px]' : 'left-[2px]'}`} />
                                                </div>
                                            </div>

                                            <AnimatePresence>
                                                {expiration && (
                                                    <motion.div
                                                        initial={{ height: 0, opacity: 0 }}
                                                        animate={{ height: "auto", opacity: 1 }}
                                                        exit={{ height: 0, opacity: 0 }}
                                                        className="relative pt-[2px]"
                                                    >
                                                        <div
                                                            className="w-full h-[36px] px-3 border border-[#2D2D2D] rounded-[8px] bg-[#1a1b20] hover:border-gray-500 transition-colors flex items-center justify-between cursor-pointer text-[13px] font-bold text-[#6e747e]"
                                                            onClick={() => setShowExpirationMenu(!showExpirationMenu)}
                                                        >
                                                            <span>{expirationType}</span>
                                                            <ChevronDown className={`w-4 h-4 text-[#6e747e] transition-transform ${showExpirationMenu ? 'rotate-180' : ''}`} />
                                                        </div>

                                                        <AnimatePresence>
                                                            {showExpirationMenu && (
                                                                <motion.div
                                                                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                                                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                                                    transition={{ duration: 0.15, ease: 'easeOut' }}
                                                                    className="absolute bottom-[40px] left-0 w-[200px] bg-[#1a1b20] border border-[#2D2D2D] rounded-[8px] shadow-xl py-2 z-50 origin-bottom-left"
                                                                >
                                                                    {['5m', '1h', '12h', '24h', 'End of day', 'Custom'].map(opt => (
                                                                        <div
                                                                            key={opt}
                                                                            className="px-4 py-2 text-[14px] font-bold text-[#e1e4e8] hover:bg-[#2c3036] cursor-pointer transition-colors"
                                                                            onClick={() => {
                                                                                setExpirationType(opt);
                                                                                setShowExpirationMenu(false);
                                                                            }}
                                                                        >
                                                                            {opt}
                                                                        </div>
                                                                    ))}
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-[18px] pt-4 pb-2 border-t border-[#2D2D2D] mt-[20px]">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[15px] font-bold text-[#e1e4e8]">Amount</span>
                                            <div className="flex items-baseline justify-end group font-bold text-[32px]">
                                                <span className={`transition-colors mr-[1px] ${marketAmount ? 'text-[#e1e4e8]' : 'text-[#4F5B67] group-hover:text-gray-500'}`}>$</span>
                                                <div className="relative flex items-center min-w-[20px]">
                                                    {/* Invisible span dictates the dynamic width */}
                                                    <span className="invisible opacity-0 whitespace-pre pointer-events-none">
                                                        {marketAmount || '0'}
                                                    </span>
                                                    {/* Input rigidly attached to dynamic width */}
                                                    <input
                                                        type="text"
                                                        className={`absolute top-0 left-0 w-full h-full bg-transparent focus:outline-none text-left p-0 m-0 ${marketAmount ? 'text-[#e1e4e8]' : 'text-[#4F5B67] group-hover:text-gray-500 transition-colors'}`}
                                                        placeholder="0"
                                                        value={marketAmount}
                                                        onChange={(e) => setMarketAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex justify-end gap-[8px] pt-[2px]">
                                            {['+$1', '+$5', '+$10', '+$100'].map(val => (
                                                <button
                                                    key={val}
                                                    onClick={() => {
                                                        const current = parseFloat(marketAmount || '0');
                                                        const add = parseFloat(val.replace('+$', ''));
                                                        setMarketAmount((current + add).toString());
                                                    }}
                                                    className="text-[12.5px] font-bold px-[12px] py-[6px] rounded-[6px] bg-[#22252a] hover:bg-[#2c3036] text-[#b0b3b8] transition-colors shadow-sm"
                                                >
                                                    {val}
                                                </button>
                                            ))}
                                            <button
                                                onClick={() => setMarketAmount('1000')}
                                                className="text-[12.5px] font-bold px-[12px] py-[6px] rounded-[6px] bg-[#22252a] hover:bg-[#2c3036] text-[#b0b3b8] transition-colors shadow-sm"
                                            >
                                                Max
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Summary */}
                                {orderType === 'Limit' && (
                                    <div className="space-y-[14px] pt-6 pb-2 border-t border-[#2D2D2D] mt-[24px]">
                                        {tradeType === 'BUY' ? (
                                            <>
                                                <div className="flex justify-between items-center">
                                                    <span className="font-bold text-[#b0b3b8] text-[15px]">Total</span>
                                                    <span className="font-bold text-[#0094FF] text-[17px] border-b border-dotted border-[#0094FF] cursor-pointer">${totalCost.toFixed(2)}</span>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <div className="flex items-center gap-[6px]">
                                                        <span className="font-bold text-[#b0b3b8] text-[15px]">To win</span>
                                                        <Info className="w-[14px] h-[14px] text-gray-500" />
                                                    </div>
                                                    <div className="flex items-center gap-[6px]">
                                                        <span className="text-[16px] leading-none mb-0.5">💵</span>
                                                        <span className="font-bold text-[#3ceb6c] text-[17px]">${potentialReturn.toFixed(2)}</span>
                                                    </div>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="flex justify-between items-center">
                                                <div className="flex items-center gap-[6px]">
                                                    <span className="font-bold text-[#b0b3b8] text-[15px]">You'll receive</span>
                                                    <Info className="w-[14px] h-[14px] text-gray-500" />
                                                </div>
                                                <div className="flex items-center gap-[6px]">
                                                    <span className="text-[16px] leading-none mb-0.5">💵</span>
                                                    <span className="font-bold text-[#3ceb6c] text-[17px]">${totalCost.toFixed(2)}</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="pt-2 pb-4">
                                    {(!shares || parseFloat(shares) <= 0) && (
                                        <div className="flex items-center justify-center gap-2 mb-4 text-[#FF9500] text-[13.5px] font-bold">
                                            <AlertCircle className="w-4 h-4" />
                                            <span>Invalid share quantity</span>
                                        </div>
                                    )}
                                    <Button
                                        onClick={handleTradeClick}
                                        className="w-full h-[48px] text-[16px] font-bold bg-[#0094FF] hover:bg-[#0080EA] text-white rounded-[8px]"
                                    >
                                        {tradeType === 'BUY' ? `Buy ${side}` : `Sell ${side}`}
                                    </Button>
                                </div>
                            </div>

                            <div className="text-center text-[12.5px] text-[#6e747e] pt-0 pb-[20px] bg-[#1a1b20]">
                                By trading, you agree to the <a href="#" className="underline hover:text-gray-400">Terms of Use</a>.
                            </div>
                        </Card>
                    </div>
                </div>

                <TermsModal
                    isOpen={isTermsModalOpen}
                    onClose={() => setIsTermsModalOpen(false)}
                    onAccept={() => {
                        setIsTermsModalOpen(false);
                        // Automatically trigger the next modal
                        if (!trading.isProxyDeployed || !trading.isApiEnabled || !trading.isTokensApproved) {
                            setIsEnableTradingModalOpen(true);
                        }
                    }}
                />

                <EnableTradingModal
                    isOpen={isEnableTradingModalOpen}
                    onClose={() => setIsEnableTradingModalOpen(false)}
                />
            </main>
        </div>
    );
}

function MarketDetailsSkeleton() {
    return (
        <main className="container max-w-screen-xl mx-auto py-8 px-4 md:px-6 lg:px-8 animate-pulse">
            <div className="flex flex-col lg:flex-row gap-8">
                {/* Left Column */}
                <div className="flex-1 min-w-0 space-y-8">
                    {/* Header */}
                    <div className="flex items-start gap-4">
                        <Skeleton className="w-16 h-16 rounded-md" />
                        <div className="space-y-3 flex-1">
                            <Skeleton className="h-8 w-3/4 max-w-md" />
                            <div className="flex gap-2">
                                <Skeleton className="h-5 w-20 rounded-full" />
                                <Skeleton className="h-5 w-24" />
                            </div>
                        </div>
                    </div>

                    {/* Chart Area */}
                    <Skeleton className="h-[400px] w-full rounded-xl" />

                    {/* Outcomes List */}
                    <div className="space-y-4">
                        <Skeleton className="h-6 w-32" />
                        <div className="space-y-2">
                            {[1, 2, 3].map(i => (
                                <div key={i} className="flex items-center justify-between p-3 rounded-lg border h-[68px]">
                                    <div className="flex items-center gap-3 w-1/2">
                                        <Skeleton className="w-1 h-8 rounded-full" />
                                        <div className="space-y-2 flex-1">
                                            <Skeleton className="h-4 w-3/4" />
                                            <Skeleton className="h-3 w-1/4" />
                                        </div>
                                    </div>
                                    <div className="flex gap-2 w-1/3 justify-end">
                                        <Skeleton className="h-8 w-20 rounded-md" />
                                        <Skeleton className="h-8 w-20 rounded-md" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right Column */}
                <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0">
                    <div className="sticky top-24 h-[600px] w-full rounded-[16px] border border-[#2D2D2D] bg-[#1e2025] px-[20px] pt-[25px] flex flex-col gap-6 shadow-2xl overflow-hidden">

                        {/* Top Name & Limit */}
                        <div className="flex justify-between items-center w-full">
                            <div className="h-5 w-[140px] rounded-md bg-[#252831]"></div>
                            <div className="h-5 w-[36px] rounded-md bg-[#252831]"></div>
                        </div>

                        {/* Buy / Sell Tabs */}
                        <div className="grid grid-cols-2 gap-3 w-full">
                            <div className="h-10 w-full rounded-md bg-[#252831]"></div>
                            <div className="h-10 w-full rounded-md bg-[#252831]"></div>
                        </div>

                        {/* Price Toggle squares (Yes / No) */}
                        <div className="grid grid-cols-2 gap-3 w-full border-t border-[#2D2D2D] pt-6 mt-[-10px]">
                            <div className="h-[100px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[100px] w-full rounded-[10px] bg-[#22252a]"></div>
                        </div>

                        {/* Limit Price / Shares List Inputs */}
                        <div className="space-y-[18px] w-full">
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                        </div>

                        {/* Extra spacer for the bottom if needed to match height */}
                        <div className="flex-1"></div>
                    </div>
                </div>
            </div>
        </main>
    );
}
