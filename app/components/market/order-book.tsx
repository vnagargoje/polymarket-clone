import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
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
    const p = parseFloat(priceStr) * 100;
    return `${p.toFixed(1)}¢`;
}

/** Full-precision share display: 6,003,338.25 */
function formatShares(sizeStr: string): string {
    const n = parseFloat(sizeStr);
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format a pre-computed cumulative dollar total */
function formatTotal(cumTotal: number): string {
    return '$' + cumTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function OrderBook({ tokenId, side }: OrderBookProps) {
    const { data, isLoading, refetch, isFetching } = useQuery<OrderBookData>({
        queryKey: ['orderbook', tokenId],
        queryFn: () => fetchOrderBook(tokenId),
        refetchInterval: 15000,
        staleTime: 10000,
        enabled: !!tokenId,
    });

    const { asks, bids, lastPrice, spread, askCumTotals, bidCumTotals } = useMemo(() => {
        if (!data) return { asks: [], bids: [], lastPrice: null, spread: null, askCumTotals: [] as number[], bidCumTotals: [] as number[] };

        let rawAsks = [...(data.asks || [])].sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
        let rawBids = [...(data.bids || [])].sort((a, b) => parseFloat(b.price) - parseFloat(a.price));

        if (side === 'NO') {
            const mirror = (entries: OrderBookEntry[]) =>
                entries.map(e => ({ price: (1 - parseFloat(e.price)).toFixed(4), size: e.size }));
            rawAsks = mirror(data.bids || []).sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
            rawBids = mirror(data.asks || []).sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
        }

        const topAsk = rawAsks.length ? parseFloat(rawAsks[rawAsks.length - 1].price) : null;
        const topBid = rawBids.length ? parseFloat(rawBids[0].price) : null;
        const lp = topBid ?? topAsk;
        const sp = topAsk !== null && topBid !== null ? Math.abs(topAsk - topBid) : null;

        // Cumulative totals from cheapest order upward (backwards pass)
        const askCumTotals: number[] = new Array(rawAsks.length);
        let runningAsk = 0;
        for (let i = rawAsks.length - 1; i >= 0; i--) {
            runningAsk += parseFloat(rawAsks[i].price) * parseFloat(rawAsks[i].size);
            askCumTotals[i] = runningAsk;
        }

        const bidCumTotals: number[] = new Array(rawBids.length);
        let runningBid = 0;
        for (let i = 0; i < rawBids.length; i++) {
            runningBid += parseFloat(rawBids[i].price) * parseFloat(rawBids[i].size);
            bidCumTotals[i] = runningBid;
        }

        return { asks: rawAsks, bids: rawBids, lastPrice: lp, spread: sp, askCumTotals, bidCumTotals };
    }, [data, side]);

    const maxAskCumTotal = askCumTotals.length > 0 ? askCumTotals[0] : 1;
    const maxBidCumTotal = bidCumTotals.length > 0 ? bidCumTotals[0] : 1;
    const hasData = asks.length > 0 || bids.length > 0;

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const asksRef = useRef<HTMLDivElement>(null);
    const lastPriceRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to center the last price row on load/update
    useEffect(() => {
        if (scrollContainerRef.current && lastPriceRef.current && asksRef.current && hasData) {
            const timeoutId = setTimeout(() => {
                const container = scrollContainerRef.current;
                const target = lastPriceRef.current;
                const asksContainer = asksRef.current;
                if (!container || !target || !asksContainer) return;

                // Use the static height of the asks block to find the exact flow position 
                // of the last price row, avoiding bugs with sticky offsetTop.
                const targetTop = asksContainer.offsetTop + asksContainer.offsetHeight;
                const centerScroll = targetTop - (container.clientHeight / 2) + (target.clientHeight / 2);
                container.scrollTop = centerScroll;
            }, 100);
            return () => clearTimeout(timeoutId);
        }
    }, [tokenId, side, hasData]);

    if (isLoading) {
        return (
            <div className="space-y-1 py-4">
                {[...Array(10)].map((_, i) => (
                    <div key={i} className="flex gap-4 px-4 py-1 animate-pulse">
                        <div className="h-4 bg-[#2a2e33] rounded w-12" />
                        <div className="h-4 bg-[#2a2e33] rounded w-20 ml-auto" />
                        <div className="h-4 bg-[#2a2e33] rounded w-20" />
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="text-[13px] font-medium">

            {/* ── Column Header ── */}
            <div className="flex items-center justify-between px-0 py-2 border-b border-[#2D2D2D] mb-1">
                <span className="text-[11px] font-bold text-[#6e747e] uppercase tracking-wider flex items-center gap-2">
                    Trade {side}
                    <button
                        onClick={() => refetch()}
                        disabled={isFetching}
                        className="text-[#6e747e] hover:text-white transition-colors"
                        aria-label="Refresh order book"
                    >
                        <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
                    </button>
                </span>
                <div className="flex gap-2 text-[11px] font-bold text-[#6e747e] uppercase tracking-wider pr-1">
                    <span className="w-[70px] text-right">Price</span>
                    <span className="w-[100px] text-right">Shares</span>
                    <span className="w-[110px] text-right">Total</span>
                </div>
            </div>

            {!hasData ? (
                <div className="py-12 text-center text-[#6e747e]">No orders available</div>
            ) : (
                /*
                 * Single scroll container: Asks → [sticky Last/Spread divider] → Bids
                 * The divider has sticky top-0 so when asks scroll off the top,
                 * the divider pins itself and bids continue scrolling underneath — matching Polymarket.
                 */
                <div ref={scrollContainerRef} className="relative overflow-y-auto overflow-x-hidden no-scrollbar" style={{ maxHeight: '320px' }}>

                    {/* ASKS — red, high→low */}
                    <div className="relative" ref={asksRef}>
                        <div className="absolute left-1 bottom-1.5 z-10">
                            <span className="bg-[#e2293f] text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                                Asks
                            </span>
                        </div>
                        <div className="space-y-0">
                            {asks.map((ask, i) => {
                                const cumTotal = askCumTotals[i] ?? 0;
                                const depthPct = Math.min(100, (cumTotal / maxAskCumTotal) * 100);
                                return (
                                    <div
                                        key={i}
                                        className="relative flex items-center justify-end h-[32px] hover:bg-[#e2293f]/5 cursor-pointer transition-colors"
                                    >
                                        <div
                                            className="absolute right-0 top-0 h-full bg-[#e2293f]/10"
                                            style={{ width: `${depthPct}%` }}
                                        />
                                        <div className="relative z-10 flex gap-2 w-full justify-end items-center pr-1">
                                            <span className="w-[70px] text-right text-[#e2293f] font-semibold">
                                                {formatPrice(ask.price)}
                                            </span>
                                            <span className="w-[100px] text-right text-[#c4c7cc]">
                                                {formatShares(ask.size)}
                                            </span>
                                            <span className="w-[110px] text-right text-[#c4c7cc]">
                                                {formatTotal(cumTotal)}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/*
                     * ── Last Price + Spread ──
                     * sticky top-0: once asks scroll off the top, this bar pins itself
                     * at the top of the visible scroll area; bids scroll below it.
                     */}
                    <div ref={lastPriceRef} className="sticky top-0 bottom-0 z-20 flex items-center justify-between py-2 px-1 border-y border-[#2D2D2D] bg-[#1a1e23] whitespace-nowrap">
                        <span className="text-[12px] font-bold text-[#c4c7cc]">
                            {lastPrice !== null
                                ? <>Last: <span className="text-white">{formatPrice(lastPrice.toFixed(4))}</span></>
                                : 'No last price'}
                        </span>
                        <span className="text-[12px] font-bold text-[#c4c7cc]">
                            {spread !== null
                                ? <>Spread: <span className="text-white">{(spread * 100).toFixed(1)}¢</span></>
                                : ''}
                        </span>
                    </div>

                    {/* BIDS — green, high→low */}
                    <div className="relative">
                        <div className="absolute left-1 top-1.5 z-10">
                            <span className="bg-[#3b9f62] text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                                Bids
                            </span>
                        </div>
                        <div className="space-y-0">
                            {bids.map((bid, i) => {
                                const cumTotal = bidCumTotals[i] ?? 0;
                                const depthPct = Math.min(100, (cumTotal / maxBidCumTotal) * 100);
                                return (
                                    <div
                                        key={i}
                                        className="relative flex items-center justify-end h-[32px] hover:bg-[#3b9f62]/5 cursor-pointer transition-colors"
                                    >
                                        <div
                                            className="absolute right-0 top-0 h-full bg-[#3b9f62]/10"
                                            style={{ width: `${depthPct}%` }}
                                        />
                                        <div className="relative z-10 flex gap-2 w-full justify-end items-center pr-1">
                                            <span className="w-[70px] text-right text-[#3b9f62] font-semibold">
                                                {formatPrice(bid.price)}
                                            </span>
                                            <span className="w-[100px] text-right text-[#c4c7cc]">
                                                {formatShares(bid.size)}
                                            </span>
                                            <span className="w-[110px] text-right text-[#c4c7cc]">
                                                {formatTotal(cumTotal)}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                </div>
            )}
        </div>
    );
}
