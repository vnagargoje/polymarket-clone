import { useQuery } from '@tanstack/react-query';
import { Activity as ActivityIcon } from 'lucide-react';
import { useMemo, useEffect, useRef } from 'react';

interface OrderBookEntry {
    price: string;
    size: string;
}

interface OrderBookData {
    bids: OrderBookEntry[];
    asks: OrderBookEntry[];
    market?: string;
    asset_id?: string;
    error?: string;
}

interface OrderBookProps {
    tokenId: string;
    side: 'YES' | 'NO';
}

async function fetchOrderBook(tokenId: string): Promise<OrderBookData> {
    const res = await fetch(`/api/orderbook/${tokenId}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) throw new Error('Failed to fetch order book');
    return res.json();
}

function formatPrice(priceStr: string): string {
    const p = parseFloat(priceStr);
    return `$${p.toFixed(3).replace(/\.?0+$/, '')}`;
}

function formatShares(sizeStr: string): string {
    const n = parseFloat(sizeStr);
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatTotal(total: number): string {
    return '$' + total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function OrderBook({ tokenId, side }: OrderBookProps) {
    const { data, isLoading, refetch, isFetching } = useQuery<OrderBookData>({
        queryKey: ['orderbook', tokenId],
        queryFn: () => fetchOrderBook(tokenId),
        refetchInterval: 2000,
        staleTime: 1000,
        enabled: !!tokenId,
    });

    const { asks, bids, lastPrice, spread, midPrice, askCumSize, bidCumSize, askCumUsd, bidCumUsd } = useMemo(() => {
        if (!data) return { asks: [], bids: [], lastPrice: null, spread: null, midPrice: null, askCumSize: [] as number[], bidCumSize: [] as number[], askCumUsd: [] as number[], bidCumUsd: [] as number[] };

        // rawAsks: High -> Low (Spread is at the bottom of this list)
        // rawBids: High -> Low (Spread is at the top of this list)
        let rawAsks = [...(data.asks || [])].sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
        let rawBids = [...(data.bids || [])].sort((a, b) => parseFloat(b.price) - parseFloat(a.price));

        if (side === 'NO') {
            const mirror = (entries: OrderBookEntry[]) =>
                entries.map(e => ({ price: (1 - parseFloat(e.price)).toFixed(4), size: e.size }));
            rawAsks = mirror(data.bids || []).sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
            rawBids = mirror(data.asks || []).sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
        }

        const topAskPrice = rawAsks.length ? parseFloat(rawAsks[rawAsks.length - 1].price) : null;
        const topBidPrice = rawBids.length ? parseFloat(rawBids[0].price) : null;

        const lp = topBidPrice ?? topAskPrice;
        const sp = topAskPrice !== null && topBidPrice !== null ? Math.abs(topAskPrice - topBidPrice) : null;
        const mp = topAskPrice !== null && topBidPrice !== null ? (topAskPrice + topBidPrice) / 2 : null;

        // Cumulative totals starting from the spread outwards
        // ASKS (Summing from bottom to top)
        const aCS = new Array(rawAsks.length);
        const aCU = new Array(rawAsks.length);
        let runningAskSize = 0;
        let runningAskUsd = 0;
        for (let i = rawAsks.length - 1; i >= 0; i--) {
            const rowSize = parseFloat(rawAsks[i].size);
            const rowPrice = parseFloat(rawAsks[i].price);
            runningAskSize += rowSize;
            runningAskUsd += rowSize * rowPrice;
            aCS[i] = runningAskSize;
            aCU[i] = runningAskUsd;
        }

        // BIDS (Summing from top to bottom)
        const bCS = new Array(rawBids.length);
        const bCU = new Array(rawBids.length);
        let runningBidSize = 0;
        let runningBidUsd = 0;
        for (let i = 0; i < rawBids.length; i++) {
            const rowSize = parseFloat(rawBids[i].size);
            const rowPrice = parseFloat(rawBids[i].price);
            runningBidSize += rowSize;
            runningBidUsd += rowSize * rowPrice;
            bCS[i] = runningBidSize;
            bCU[i] = runningBidUsd;
        }

        return { asks: rawAsks, bids: rawBids, lastPrice: lp, spread: sp, midPrice: mp, askCumSize: aCS, bidCumSize: bCS, askCumUsd: aCU, bidCumUsd: bCU };
    }, [data, side]);

    const maxCumSize = Math.max(
        askCumSize.length > 0 ? askCumSize[0] : 0,
        bidCumSize.length > 0 ? bidCumSize[bidCumSize.length - 1] : 0,
        1
    );

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const lastPriceRef = useRef<HTMLDivElement>(null);
    const asksContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollContainerRef.current && lastPriceRef.current && asksContainerRef.current && asks.length > 0) {
            const timeoutId = setTimeout(() => {
                const container = scrollContainerRef.current;
                const target = lastPriceRef.current;
                const asksContainer = asksContainerRef.current;
                if (!container || !target || !asksContainer) return;

                const targetTop = asksContainer.offsetTop + asksContainer.offsetHeight;
                const centerScroll = targetTop - (container.clientHeight / 2) + (target.clientHeight / 2);
                container.scrollTop = centerScroll;
            }, 100);
            return () => clearTimeout(timeoutId);
        }
    }, [tokenId, side, asks.length]);

    if (isLoading) return <div className="p-12 text-center text-muted-foreground/40 italic">Loading...</div>;

    const hasData = asks.length > 0 || bids.length > 0;

    return (
        <div className="flex flex-col h-full bg-[#161a24] relative z-0">
            {/* Table Header */}
            <div className="grid grid-cols-3 px-6 py-2.5 border-b border-white/[0.04] text-[10px] font-black uppercase tracking-[0.10em] text-muted-foreground/30 shrink-0 bg-[#0e1116] z-40 relative">
                <span className="text-left">Price</span>
                <span className="text-center">Shares</span>
                <span className="text-right">Total</span>
            </div>

            {data?.error ? (
                <div className="py-20 flex flex-col items-center justify-center text-[#e2293f]/40 italic text-[13px] px-8 text-center space-y-3">
                    <ActivityIcon className="w-5 h-5 opacity-20" />
                    <span>{data.error}</span>
                    <button
                        onClick={() => refetch()}
                        className="mt-2 px-4 py-1.5 bg-white/5 hover:bg-white/10 rounded-md text-[10px] uppercase font-black tracking-widest transition-colors text-foreground/60 hover:text-foreground"
                    >
                        Retry Connection
                    </button>
                </div>
            ) : !hasData ? (
                <div className="py-12 text-center text-muted-foreground/40 italic text-[13px]">No orders available</div>
            ) : (
                <div
                    ref={scrollContainerRef}
                    className="relative overflow-y-auto no-scrollbar scroll-smooth flex flex-col"
                    style={{ maxHeight: '440px' }}
                >
                    {/* ASKS */}
                    <div ref={asksContainerRef} className="flex flex-col shrink-0">
                        <div className="px-6 py-2 text-[9px] font-black uppercase tracking-[0.10em] text-[#ef4444]/60 sticky top-0 bg-[#161a24] backdrop-blur-md z-30 border-b border-white/[0.03]">
                            Asks
                        </div>
                        <div className="flex flex-col">
                            {asks.map((ask, i) => {
                                const depthPct = Math.min(100, (askCumSize[i] / maxCumSize) * 100);
                                return (
                                    <div key={`ask-${i}`} className="relative group cursor-pointer h-[32px] flex items-center px-6 hover:bg-white/[0.03] transition-colors">
                                        <div
                                            className="absolute right-0 top-0 bottom-0 bg-[#ef4444]/10 transition-all duration-300"
                                            style={{ width: `${depthPct}%` }}
                                        />
                                        <div className="relative z-10 grid grid-cols-3 w-full items-center text-[12.5px] font-medium">
                                            <span className="text-[#ef4444] font-bold tracking-tight">{formatPrice(ask.price)}</span>
                                            <span className="text-muted-foreground/60 text-center font-bold">{formatShares(ask.size)}</span>
                                            <span className="text-muted-foreground/60 text-right font-bold tabular-nums">{formatTotal(askCumUsd[i])}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Separator Row */}
                    <div
                        ref={lastPriceRef}
                        className="grid grid-cols-3 bg-[#1b1e28] border-y border-white/[0.04] px-6 py-3 text-[11px] text-muted-foreground/40 sticky top-0 bottom-0 z-20 backdrop-blur-xl shrink-0"
                    >
                        <div className="flex items-center gap-1.5 justify-start">
                            <span>Spread:</span>
                            <span>{spread !== null ? `${(spread * 100).toFixed(1)}¢` : '--'}</span>
                        </div>
                        <div className="text-[15px] text-foreground tracking-[0.5px] flex items-center gap-1.5 justify-center">
                            {lastPrice !== null ? `${(lastPrice * 100).toFixed(0)}¢` : '--'}
                            <span className="text-[14px] text-white lowercase tracking-[0.1em]">last</span>
                        </div>
                        <div className="flex items-center gap-1.5 justify-end">
                            <span>Mid:</span>
                            <span>{midPrice !== null ? `${(midPrice * 100).toFixed(1)}¢` : '--'}</span>
                        </div>
                    </div>

                    {/* BIDS */}
                    <div className="flex flex-col shrink-0">
                        <div className="px-6 py-2 text-[9px] font-black uppercase tracking-[0.10em] text-[#22c55e]/60 sticky top-[28px] bg-[#161a24] backdrop-blur-md z-30 border-b border-white/[0.03]">
                            Bids
                        </div>
                        <div className="flex flex-col">
                            {bids.map((bid, i) => {
                                const depthPct = Math.min(100, (bidCumSize[i] / maxCumSize) * 100);
                                return (
                                    <div key={`bid-${i}`} className="relative group cursor-pointer h-[32px] flex items-center px-6 hover:bg-white/[0.03] transition-colors">
                                        <div
                                            className="absolute right-0 top-0 bottom-0 bg-[#22c55e]/10 transition-all duration-300"
                                            style={{ width: `${depthPct}%` }}
                                        />
                                        <div className="relative z-10 grid grid-cols-3 w-full items-center text-[12.5px] font-medium">
                                            <span className="text-[#22c55e] font-bold tracking-tight">{formatPrice(bid.price)}</span>
                                            <span className="text-muted-foreground/60 text-center font-bold">{formatShares(bid.size)}</span>
                                            <span className="text-muted-foreground/60 text-right font-bold tabular-nums">{formatTotal(bidCumUsd[i])}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
            <div className="h-0 w-full shrink-0" />
        </div>
    );
}
