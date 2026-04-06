import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router';
import { getMarket, getMarketOutcomes, getMarketActivity } from '~/services/api/markets';
import Icon from '@mdi/react';
import { mdiCheckboxMarkedOutline } from '@mdi/js';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { Skeleton } from '~/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { AlertCircle, TrendingUp, ChevronDown, Info, Activity as ActivityIcon, ChevronLeft } from 'lucide-react';
import { cn } from '~/utils/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { MultiOutcomeChart, OUTCOME_COLORS } from '~/components/market/multi-outcome-chart';
import type { OutcomeSeries, ChartInterval } from '~/components/market/multi-outcome-chart';
import { OrderBook } from '~/components/market/order-book';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';
import { useStore } from '~/stores/useStore';
import { EnableTradingModal } from '~/components/Modals/EnableTradingModal';
import { TermsModal } from '~/components/Modals/TermsModal';
import { toast } from '~/hooks/use-toast';
import { CommentSection } from '~/components/market/comment-section';
import { ChartHeader, type ChartTab } from '~/components/market/chart-header';
import { MarketHeaderV2 } from '~/components/market/market-header-v2';
import { PriceChart } from '~/components/market/price-chart';
import { UserActivityChart } from '~/components/market/user-activity-chart';
import { BinaryOutcomeBar } from '~/components/market/binary-outcome-bar';
import { getUnderlyingAsset, extractTargetPrice } from '~/utils/asset-utils';
import { fetchOHLCData } from '~/services/api/prices';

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

    const [orderBookSide, setOrderBookSide] = useState<'YES' | 'NO'>('YES');
    // Dedicated state for which outcome's order book to show (independent of trade panel activeOutcome)
    const [orderBookOutcomeId, setOrderBookOutcomeId] = useState<string | null>(null);

    const [isOutcomesExpanded, setIsOutcomesExpanded] = useState(false);
    const [isRulesExpanded, setIsRulesExpanded] = useState(true);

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
        staleTime: 60000,
    });

    // Chart State
    const [chartInterval, setChartInterval] = useState<ChartInterval>('all');
    const [activeChartTab, setActiveChartTab] = useState<ChartTab>('probability');
    const [chartViewMode, setChartViewMode] = useState<'multi' | 'single'>('multi');
    const [hoveredOhlc, setHoveredOhlc] = useState<any>(null);


    // Asset Detection
    const assetInfo = useMemo(() => {
        if (!market) return null;
        return getUnderlyingAsset(market.title, market.category);
    }, [market]);

    const targetPrice = useMemo(() => {
        if (!market) return null;
        return extractTargetPrice(market.title);
    }, [market]);

    // Fetch Asset OHLC Data
    const { data: ohlcData, isLoading: isOhlcLoading } = useQuery({
        queryKey: ['ohlc', assetInfo?.symbol, chartInterval],
        queryFn: () => fetchOHLCData(assetInfo!.symbol,
            chartInterval === '1h' ? '1m' :
                chartInterval === '6h' ? '5m' :
                    chartInterval === '1d' ? '15m' :
                        chartInterval === '1w' ? '1h' : '4h'
        ),
        enabled: !!assetInfo?.symbol && (activeChartTab === 'candlestick' || activeChartTab === 'asset'),
    });


    const {
        data: outcomes,
    } = useQuery({
        queryKey: ['outcomes', marketId],
        queryFn: () => getMarketOutcomes(marketId),
        enabled: !!market,
        staleTime: 60000,
    });

    // ── Pre-calculate probability legend (YES/NO) ──
    const { legendYesPrice, legendNoPrice } = useMemo(() => {
        if (!outcomes || outcomes.length < 2) return {};
        const yes = outcomes.find(o => o.name === 'Yes');
        const no = outcomes.find(o => o.name === 'No');
        if (yes && no) {
            return {
                legendYesPrice: yes.price ? yes.price * 100 : undefined,
                legendNoPrice: no.price ? no.price * 100 : undefined
            };
        }
        const sorted = [...outcomes].sort((a, b) => (b.price || 0) - (a.price || 0));
        return {
            legendYesPrice: sorted[0]?.price ? sorted[0].price * 100 : undefined,
            legendNoPrice: undefined
        };
    }, [outcomes]);

    // Live WebSocket prices for all outcomes
    const livePrices = useRealTimePrices(market?.clobTokenIds || []);
    const isLivePricesLoading = false;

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
        if (!trading.isTermsAccepted) {
            setIsTermsModalOpen(true);
            return;
        }

        if (!trading.isProxyDeployed || !trading.isApiEnabled || !trading.isTokensApproved) {
            setIsEnableTradingModalOpen(true);
            return;
        }

        toast({
            title: "Trade Submitted",
            description: `Placing ${tradeType} ${side} order for ${orderType === 'Limit' ? shares : marketAmount} shares...`,
        });
    };

    // Merge live prices with outcomes
    const outcomesWithLivePrices = useMemo(() => {
        return outcomes?.map((outcome) => {
            const livePrice = !isLivePricesLoading && livePrices && outcome.clobTokenId && outcome.clobTokenId !== '_timestamp'
                ? (livePrices as any)[outcome.clobTokenId]
                : undefined;

            return {
                ...outcome,
                price: (livePrice !== undefined && livePrice !== null) ? livePrice : outcome.price
            };
        });
    }, [outcomes, livePrices, isLivePricesLoading]);

    const [prevSelectedId, setPrevSelectedId] = useState<string | null>(null);

    useEffect(() => {
        if (outcomesWithLivePrices && outcomesWithLivePrices.length > 0) {
            const sortedList = [...outcomesWithLivePrices].sort((a, b) => (b.price || 0) - (a.price || 0));
            const isBinaryEnv = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');

            const defaultOutcome = isBinaryEnv
                ? sortedList.find(o => o.name === 'Yes') || sortedList[0]
                : sortedList[0];

            if (!selectedOutcomeId) {
                setSelectedOutcomeId(defaultOutcome.id);
                setPrevSelectedId(defaultOutcome.id);
                const p = defaultOutcome.price || 0;
                const baseP = side === 'YES' ? p : (1 - p);
                setLimitPrice(baseP.toFixed(3));
            }
            else if (selectedOutcomeId && !prevSelectedId) {
                setPrevSelectedId(selectedOutcomeId);
                const current = outcomesWithLivePrices.find(o => o.id === selectedOutcomeId);
                if (current) {
                    const p = side === 'YES' ? current.price : (1 - current.price);
                    setLimitPrice(p.toFixed(3));
                }
            }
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

    // Switch to probability chart when an outcome is selected
    useEffect(() => {
        if (selectedOutcomeId) {
            setActiveChartTab('probability');
        }
    }, [selectedOutcomeId]);

    const chartOutcomes: OutcomeSeries[] = useMemo(() => {
        if (!outcomesWithLivePrices) return [];
        const isBin = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');

        // Use activeOutcome if it exists, otherwise use selectedOutcomeId
        const active = outcomesWithLivePrices.find(o =>
            (isBin ? o.name === 'Yes' : o.id === selectedOutcomeId)
        ) || outcomesWithLivePrices[0];

        const eligible = outcomesWithLivePrices.filter(o => {
            if (isBin && o.name === 'No') return false;
            if (o.name === 'Other') return false;
            if (o.name.startsWith('Person ')) return false;
            return !!o.clobTokenId;
        });

        // If in 'single' mode, only show the active outcome
        const finalSet = chartViewMode === 'single'
            ? [active]
            : (() => {
                const top4 = [...eligible].sort((a, b) => (b.price || 0) - (a.price || 0)).slice(0, 4);
                const set = [...top4];
                if (active && !set.find(o => o.id === active.id)) {
                    set.pop();
                    set.push(active);
                }
                return set;
            })();

        return finalSet
            .map((o, i) => ({
                id: o.id,
                name: (isBin && o.name === 'Yes') ? (market?.title ?? 'Yes') : o.name,
                clobTokenId: o.clobTokenId!,
                color: OUTCOME_COLORS[i] ?? '#6baaf5',
                currentPrice: o.price,
            }));
    }, [outcomesWithLivePrices, outcomes, market, selectedOutcomeId, chartViewMode]);

    const isBinaryMain = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');

    const activeOutcome = isBinaryMain
        ? outcomesWithLivePrices?.find((o: any) => o.name === 'Yes') || outcomesWithLivePrices?.[0]
        : outcomesWithLivePrices?.find((o: any) => o.id === selectedOutcomeId) || outcomesWithLivePrices?.[0];

    const yesOutcome = outcomesWithLivePrices?.find((o: any) => o.name === 'Yes');
    const noOutcome = outcomesWithLivePrices?.find((o: any) => o.name === 'No');

    const yesPrice = yesOutcome?.price ?? activeOutcome?.price ?? 0;
    const noPrice = noOutcome?.price ?? (1 - yesPrice);

    const displayTitle = (activeOutcome?.name === 'Yes' || activeOutcome?.name === 'No') && market?.title
        ? market.title
        : (activeOutcome?.name || "Select Outcome");

    const displayPrice = side === 'YES' ? (yesPrice || 0) : (noPrice || 0);
    const shareCount = parseFloat(shares) || 0;
    const priceValue = parseFloat(limitPrice) || displayPrice || 0;

    // Calculations
    const totalCost = shareCount * priceValue;
    const maxPayout = shareCount * 1;
    const potentialReturn = maxPayout - totalCost;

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
            {/* Removed CategoryBar per request */}
            <main className="container max-w-screen-xl mx-auto py-8 px-4 md:px-6 lg:px-8 relative">

                {/* Sticky Header */}
                <div
                    className={cn(
                        "fixed top-[64px] left-0 right-0 z-40 pointer-events-none transition-all duration-500 ease-out",
                        isCompactHeader ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-6"
                    )}
                >
                    <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 flex gap-8">
                        <div className="flex-1 min-w-0 flex items-center gap-3 bg-[#0d0e12]/95 backdrop-blur-xl border-x border-b border-[#2D2D2D]/40 shadow-[0_8px_30px_rgb(0,0,0,0.5)] pointer-events-auto py-3 px-5 rounded-b-2xl">
                            {market.image && (
                                <img src={market.image} alt={market.title} className="w-8 h-8 rounded-lg object-cover flex-shrink-0 border border-white/10" />
                            )}
                            <h1 className="font-bold text-[#e1e4e8] text-[15px] truncate leading-tight tracking-tight">
                                {market.title}
                            </h1>
                        </div>
                        <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 hidden lg:block" />
                    </div>
                </div>

                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Left Column */}
                    <div className="flex-1 min-w-0 space-y-6">
                        {/* Back to Polls Button */}
                        <Link
                            to="/"
                            className="flex items-center gap-2 text-[#616880] hover:text-white transition-colors text-[13px] font-bold w-fit group"
                        >
                            <ChevronLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" />
                            <span>Back to Polls</span>
                        </Link>

                        {/* New High-Fidelity Header - Figma Image 1 Match */}
                        <MarketHeaderV2
                            title={market.title}
                            image={market.image}
                            yesPrice={activeOutcome?.price || 0.5}
                            noPrice={1 - (activeOutcome?.price || 0.5)}
                            yesChange={activeOutcome?.percentChange ?? market.percentChange ?? 0}
                            volume={market.volume || 0}
                            liquidity={market.liquidity || 0}
                            traders={market.traderCount || market.commentCount || 0}
                            closingDate={market.endDate ? format(new Date(market.endDate), 'MMM d') : '---'}
                            onVote={(side) => {
                                setSide(side.toUpperCase() as 'YES' | 'NO');
                                const sideOutcome = outcomesWithLivePrices?.find(o => o.name === (side === 'yes' ? 'Yes' : 'No'));
                                if (sideOutcome) setSelectedOutcomeId(sideOutcome.id);
                            }}
                        />

                        {/* Chart Area */}
                        <div className="space-y-6">
                            <div className="bg-[#161a24] border border-white/5 rounded-2xl p-6 shadow-2xl">
                                <ChartHeader
                                    activeTab={activeChartTab}
                                    onTabChange={setActiveChartTab}
                                    interval={chartInterval}
                                    onIntervalChange={setChartInterval}
                                    hasAsset={!!assetInfo}
                                    assetLabel={assetInfo?.label}
                                    yesPrice={legendYesPrice}
                                    noPrice={legendNoPrice}
                                    hoveredOhlc={hoveredOhlc}
                                    viewMode={chartViewMode}
                                    onViewModeChange={setChartViewMode}
                                    activeOutcomeName={activeOutcome?.name}
                                />

                                <div className="h-[240px] w-full">
                                    {activeChartTab === 'probability' ? (
                                        <MultiOutcomeChart
                                            outcomes={chartOutcomes}
                                            interval={chartInterval}
                                        />
                                    ) : activeChartTab === 'my-activity' ? (
                                        chartOutcomes.length > 0 ? (
                                            <UserActivityChart
                                                outcome={chartOutcomes[0]}
                                                interval={chartInterval}
                                            />
                                        ) : (
                                            <div className="flex items-center justify-center h-full text-muted-foreground">
                                                Loading activity data...
                                            </div>
                                        )
                                    ) : isOhlcLoading ? (
                                        <div className="flex items-center justify-center h-full text-muted-foreground animate-pulse">
                                            <TrendingUp className="w-5 h-5 mr-3" />
                                            <span>Loading price data...</span>
                                        </div>
                                    ) : (
                                        <PriceChart
                                            data={ohlcData || []}
                                            interval={chartInterval}
                                            isCandlestick={activeChartTab === 'candlestick'}
                                            onHover={setHoveredOhlc}
                                            assetLabel={assetInfo?.label}
                                            targetPrice={targetPrice}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Outcomes List - hidden for binary markets */}
                        {!isBinaryMain && <div className="rounded-2xl border border-white/5 bg-[#161a24] overflow-hidden shadow-2xl relative">
                            {/* Binary market: show split bar UI */}
                            {isBinaryMain && outcomesWithLivePrices && outcomesWithLivePrices.length >= 2 ? (
                                <BinaryOutcomeBar
                                    yesPrice={yesPrice}
                                    noPrice={noPrice}
                                    yesVolume={outcomesWithLivePrices.find(o => o.name === 'Yes')?.volume}
                                    noVolume={outcomesWithLivePrices.find(o => o.name === 'No')?.volume}
                                    selectedSide={side}
                                    tradeType={tradeType}
                                    onSelect={(s) => {
                                        setSide(s);
                                        const target = outcomesWithLivePrices.find(o => o.name === (s === 'YES' ? 'Yes' : 'No'));
                                        if (target) { setSelectedOutcomeId(target.id); setOrderBookOutcomeId(target.id); }
                                    }}
                                />
                            ) : (
                                <>
                                    <div className="grid grid-cols-[1fr_120px_300px] px-8 py-4 border-b border-white/5 text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground/60 bg-[#0e1116]">
                                        <span>Option</span>
                                        <span className="text-right pr-4">Probability</span>
                                        <span></span>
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
                                                .sort((a, b) => (b.price || 0) - (a.price || 0))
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
                                                                    setSelectedOutcomeId(outcome.id);
                                                                    setOrderBookOutcomeId(outcome.id);
                                                                }}
                                                                className={cn(
                                                                    "relative px-8 py-5 transition-all duration-300 cursor-pointer group grid grid-cols-[1fr_minmax(120px,auto)_minmax(280px,auto)] items-center",
                                                                    isSelected ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
                                                                )}
                                                            >
                                                                {isSelected && (
                                                                    <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-surge-purple shadow-[0_0_15px_rgba(168,85,247,0.4)]" />
                                                                )}

                                                                <div className="flex items-center gap-4 min-w-0">
                                                                    {/* Indicator Dot */}
                                                                    <div className={cn(
                                                                        "w-2 h-2 rounded-full shrink-0",
                                                                        isSelected ? "bg-surge-purple shadow-[0_0_8px_rgba(168,85,247,0.6)]" : "bg-[#2c3036]"
                                                                    )} />

                                                                    <div className="min-w-0">
                                                                        <div className="font-semibold text-[16px] text-foreground tracking-tight truncate leading-tight mb-0.5 group-hover:text-white transition-colors">
                                                                            {displayName}
                                                                        </div>
                                                                        <div className="text-[12px] text-muted-foreground/40 font-medium tracking-wide">
                                                                            ${(originalOutcome?.volume || 0).toLocaleString()} Vol.
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                <div className="px-4 w-[140px] shrink-0">
                                                                    <div className="flex items-baseline gap-2 mb-2">
                                                                        <span className="text-[19px] font-bold text-foreground tracking-tighter">
                                                                            {Math.round(currentPrice * 100)}%
                                                                        </span>
                                                                        {priceChangePercent !== 0 && (
                                                                            <div className={cn(
                                                                                "flex items-center gap-0.5 text-[11px] font-bold shrink-0",
                                                                                priceChangePercent > 0 ? "text-[#22c55e]" : "text-[#ef4444]"
                                                                            )}>
                                                                                <span className="text-[9px]">{priceChangePercent > 0 ? '▲' : '▼'}</span>
                                                                                {Math.abs(priceChange * 100).toFixed(0)}%
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    <div className="h-[3px] w-full max-w-[90px] bg-white/[0.08] rounded-full overflow-hidden flex shadow-inner">
                                                                        <motion.div
                                                                            layout
                                                                            initial={{ width: 0 }}
                                                                            animate={{ width: `${currentPrice * 100}%` }}
                                                                            transition={{ duration: 0.8, ease: "easeOut" }}
                                                                            className="h-full bg-surge-purple rounded-full shadow-[0_0_12px_rgba(168,85,247,0.5)]"
                                                                        />
                                                                    </div>
                                                                </div>

                                                                <div className="flex gap-2.5 justify-end h-full items-center">
                                                                    {(() => {
                                                                        const isYesActive = isSelected && side === 'YES';
                                                                        const isNoActive = isSelected && side === 'NO';
                                                                        const commonBtn = "h-[40px] w-[124px] rounded-xl text-[12px] font-bold tracking-tight transition-all duration-300 border flex items-center justify-center";

                                                                        return tradeType === 'BUY' ? (
                                                                            <>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setSide('YES');
                                                                                        setTradeType('BUY');
                                                                                        setLimitPrice(currentPrice.toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isYesActive
                                                                                            ? "!bg-[#22c55e] border-[#22c55e] !text-[#031A0B] shadow-[0_0_12px_rgba(34,197,94,0.3)] focus:outline-none"
                                                                                            : "bg-[#22c55e]/10 border-[#22c55e]/15 text-[#22c55e] hover:bg-[#22c55e]/20 focus:outline-none"
                                                                                    )}
                                                                                >
                                                                                    Buy Yes {(currentPrice * 100).toFixed(1)}¢
                                                                                </Button>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setSide('NO');
                                                                                        setTradeType('BUY');
                                                                                        setLimitPrice((1 - currentPrice).toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isNoActive
                                                                                            ? "!bg-[#ef4444] border-[#ef4444] !text-[#031A0B] shadow-[0_0_12px_rgba(239,68,68,0.2)] focus:outline-none"
                                                                                            : "bg-[#ef4444]/10 border-[#ef4444]/15 text-[#ef4444] hover:bg-[#ef4444]/20 focus:outline-none"
                                                                                    )}
                                                                                >
                                                                                    Buy No {((1 - currentPrice) * 100).toFixed(1)}¢
                                                                                </Button>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setSide('YES');
                                                                                        setTradeType('SELL');
                                                                                        setLimitPrice(currentPrice.toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isYesActive
                                                                                            ? "!bg-[#22c55e] border-[#22c55e] !text-[#031A0B] shadow-[0_0_12px_rgba(34,197,94,0.15)] focus:outline-none"
                                                                                            : "bg-[#22c55e]/10 border-[#22c55e]/15 text-[#22c55e] hover:bg-[#22c55e]/20 focus:outline-none"
                                                                                    )}
                                                                                >
                                                                                    Sell Yes {(currentPrice * 100).toFixed(1)}¢
                                                                                </Button>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        setSelectedOutcomeId(outcome.id);
                                                                                        setSide('NO');
                                                                                        setTradeType('SELL');
                                                                                        setLimitPrice((1 - currentPrice).toFixed(3));
                                                                                    }}
                                                                                    className={cn(
                                                                                        commonBtn,
                                                                                        isNoActive
                                                                                            ? "!bg-[#ef4444] border-[#ef4444] !text-[#031A0B] shadow-[0_0_12px_rgba(239,68,68,0.15)] focus:outline-none"
                                                                                            : "bg-[#ef4444]/10 border-[#ef4444]/15 text-[#ef4444] hover:bg-[#ef4444]/20 focus:outline-none"
                                                                                    )}
                                                                                >
                                                                                    Sell No {((1 - currentPrice) * 100).toFixed(1)}¢
                                                                                </Button>
                                                                            </>
                                                                        );
                                                                    })()}
                                                                </div>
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
                                </>
                            )}
                        </div>}

                        {/* ── New Section: Resolution Rules (Figma) ── */}
                        <Card className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
                            <div
                                className="px-6 py-3 flex items-center justify-between bg-[#161a24] cursor-pointer group"
                                onClick={() => setIsRulesExpanded(!isRulesExpanded)}
                            >
                                <h3 className="text-base font-semibold text-[#B0B8CC] flex items-center gap-2 group-hover:text-foreground transition-colors">
                                    <Icon path={mdiCheckboxMarkedOutline} size={0.8} className="text-surge-purple shrink-0" />
                                    Resolution Rules
                                </h3>
                                <ChevronDown className={cn("w-5 h-5 text-muted-foreground/40 transition-transform duration-300", isRulesExpanded ? "rotate-180" : "rotate-0")} />
                            </div>
                            <AnimatePresence>
                                {isRulesExpanded && (
                                    <motion.div
                                        initial={{ height: 0, opacity: 0 }}
                                        animate={{ height: "auto", opacity: 1 }}
                                        exit={{ height: 0, opacity: 0 }}
                                        transition={{ duration: 0.3, ease: "easeInOut" }}
                                    >
                                        <div className="p-4 space-y-3 pt-0 border-t border-white/[0.03]">
                                            {/* Status Banner */}
                                            <div className="bg-[#f0a500]/10 border border-[#f0a500]/20 rounded-xl px-4 py-3 flex items-center gap-3 mt-3">
                                                <div className="w-2.5 h-2.5 rounded-full bg-[#f0a500] shrink-0" />
                                                <span className="text-sm">⌛</span>
                                                <span className="text-[13px] text-[#f0a500]">
                                                    Market is active — resolves by {market.endDate ? new Date(market.endDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'TBD'} at 11:59 PM UTC
                                                </span>
                                            </div>

                                            {/* Rule Conditions (Parsed) */}
                                            {(() => {
                                                const rules = market.rules || '';
                                                const yesPart = rules.match(/Resolves YES if (.*?)(?=\. Resolves NO|$)/i)?.[1] || market.description;
                                                const noPart = rules.match(/Resolves NO if (.*?)(?=\.|$)/i)?.[1] || "no such price is reached by the deadline, or if the market is closed early without the threshold being met.";

                                                return (
                                                    <div className="space-y-3">
                                                        <div className="bg-[#0e1116] border border-white/5 rounded-xl p-4 flex items-start gap-3">
                                                            <div className="w-5 h-5 rounded-full border border-surge-green/30 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_10px_rgba(59,159,98,0.1)]">
                                                                <span className="text-[10px] text-surge-green leading-none">✓</span>
                                                            </div>
                                                            <div className="text-[13px] text-muted-foreground leading-relaxed">
                                                                Resolves <span className="text-surge-green font-bold">YES</span> if {yesPart}
                                                            </div>
                                                        </div>
                                                        <div className="bg-[#0e1116] border border-white/5 rounded-xl p-4 flex items-start gap-3">
                                                            <div className="w-5 h-5 rounded-full border border-surge-red/30 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_10px_rgba(226,41,63,0.1)]">
                                                                <span className="text-[10px] text-surge-red leading-none">✕</span>
                                                            </div>
                                                            <div className="text-[13px] text-muted-foreground leading-relaxed">
                                                                Resolves <span className="text-surge-red font-bold">NO</span> if {noPart}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })()}

                                            {market.resolutionSource && (
                                                <div className="pt-2">
                                                    <div className="text-[12px] italic text-muted-foreground/40">
                                                        Resolution source: {market.resolutionSource}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </Card>

                        {/* ── New Section: Order Book (Figma) ── */}
                        <Card className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
                            <div className="px-6 py-4 border-b border-white/[0.03] flex items-center justify-between">
                                <h3 className="text-base font-semibold text-[#B0B8CC] flex items-center gap-2">
                                    Order Book
                                </h3>
                                <div className="flex bg-[#0e1116] p-1 rounded-xl border border-[#2a2e33]/80 shadow-inner">
                                    <button
                                        onClick={() => setOrderBookSide('YES')}
                                        className={cn(
                                            "text-[11px] font-black px-5 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border",
                                            orderBookSide === 'YES'
                                                ? "bg-[#061a11] text-[#22c55e] border-[#22c55e]/20 shadow-[0_0_15px_rgba(34,197,94,0.1)]"
                                                : "text-muted-foreground/30 hover:text-foreground/60 border-transparent"
                                        )}
                                    >
                                        YES
                                    </button>
                                    <button
                                        onClick={() => setOrderBookSide('NO')}
                                        className={cn(
                                            "text-[11px] font-black px-5 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border",
                                            orderBookSide === 'NO'
                                                ? "bg-[#1a0606] text-[#ef4444] border-[#ef4444]/20 shadow-[0_0_15px_rgba(239,68,68,0.1)]"
                                                : "text-muted-foreground/30 hover:text-foreground/60 border-transparent"
                                        )}
                                    >
                                        NO
                                    </button>
                                </div>
                            </div>
                            <div className="p-0">
                                {activeOutcome?.clobTokenId ? (
                                    <OrderBook tokenId={activeOutcome.clobTokenId} side={orderBookSide} />
                                ) : (
                                    <div className="p-8 text-center text-muted-foreground/40 italic text-[13px]">
                                        No order book available for this outcome
                                    </div>
                                )}
                            </div>
                        </Card>

                        {/* Comment Section */}
                        <CommentSection
                            marketId={market.id}
                            eventId={market.eventId || market.id}
                            commentCount={market.commentCount}
                            liquidity={market.liquidity}
                        />
                    </div>

                    {/* Right Column */}
                    <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 space-y-6">
                        <Card className="sticky top-[138px] border-[#2D2D2D] shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[16px]">
                            <div className="p-4 bg-[#0e1116]">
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

                            <div className="px-4 pt-3 pb-0 space-y-3 bg-[#161a24]">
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

                                {orderType === 'Limit' ? (
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[14.5px] font-bold text-[#e1e4e8]">Limit Price</span>
                                            <div className="flex items-center border border-[#2D2D2D] rounded-[8px] bg-[#0e1116] hover:border-gray-500 transition-colors h-[40px] w-[160px]">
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
                                                        if (rawVal.endsWith('.')) return;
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
                                                <div className="flex items-center border border-[#2D2D2D] hover:border-[#0094FF] transition-colors rounded-[8px] bg-[#0e1116] h-[40px] w-[160px] px-3">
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
                                                            className="w-full h-[36px] px-3 border border-[#2D2D2D] rounded-[8px] bg-[#0e1116] hover:border-gray-500 transition-colors flex items-center justify-between cursor-pointer text-[13px] font-bold text-[#6e747e]"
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
                                                                    className="absolute bottom-[40px] left-0 w-[200px] bg-[#0e1116] border border-[#2D2D2D] rounded-[8px] shadow-xl py-2 z-50 origin-bottom-left"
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
                                                    <span className="invisible opacity-0 whitespace-pre pointer-events-none">
                                                        {marketAmount || '0'}
                                                    </span>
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

                            <div className="text-center text-[12.5px] text-[#6e747e] pt-0 pb-[20px] bg-[#161a24]">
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
                <div className="flex-1 min-w-0 space-y-8">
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
                    <Skeleton className="h-[400px] w-full rounded-xl" />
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
                <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0">
                    <div className="sticky top-24 h-[600px] w-full rounded-[16px] border border-[#2D2D2D] bg-[#1e2025] px-[20px] pt-[25px] flex flex-col gap-6 shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center w-full">
                            <div className="h-5 w-[140px] rounded-md bg-[#252831]"></div>
                            <div className="h-5 w-[36px] rounded-md bg-[#252831]"></div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 w-full">
                            <div className="h-10 w-full rounded-md bg-[#252831]"></div>
                            <div className="h-10 w-full rounded-md bg-[#252831]"></div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 w-full border-t border-[#2D2D2D] pt-6 mt-[-10px]">
                            <div className="h-[100px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[100px] w-full rounded-[10px] bg-[#22252a]"></div>
                        </div>
                        <div className="space-y-[18px] w-full">
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                            <div className="h-[46px] w-full rounded-[10px] bg-[#22252a]"></div>
                        </div>
                        <div className="flex-1"></div>
                    </div>
                </div>
            </div>
        </main>
    );
}

