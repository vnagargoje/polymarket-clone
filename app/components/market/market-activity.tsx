import React, { useState, useEffect, useRef } from 'react';
import { cn } from '~/utils/utils';
import { ArrowUp, ArrowDown } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useMarketActivityQuery } from '~/hooks/queries/markets';
import { useParams } from 'react-router';

interface ActivityItem {
    id: string;
    timestamp: number;
    userAddress: string;
    userName?: string;
    profileImage?: string;
    type: string;
    side: 'BUY' | 'SELL';
    size: number;
    price: number;
    usdcSize: number;
    outcome: string;
    candidate?: string;
}

function ActivitySkeleton() {
    return (
        <div className="space-y-4">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse">
                    <div className="w-8 h-8 rounded-full bg-white/5" />
                    <div className="flex-1 h-4 bg-white/5 rounded" />
                    <div className="w-8 h-3 bg-white/5 rounded" />
                </div>
            ))}
        </div>
    );
}

export function MarketActivity({
    conditionId,
    eventId
}: {
    conditionId?: string;
    eventId?: string;
}) {
    const { id: marketId } = useParams();
    const [filter, setFilter] = useState<'all' | 'BUY' | 'SELL'>('all');
    const [allActivity, setAllActivity] = useState<ActivityItem[]>([]);
    const [offset, setOffset] = useState(0);
    const [isFetchingMore, setIsFetchingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const observerTarget = useRef(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [isAtTop, setIsAtTop] = useState(true);

    // Track scroll position to determine if we should prepend live items
    useEffect(() => {
        const handleScroll = () => {
            if (!scrollContainerRef.current) return;
            const scrollPos = window.scrollY;
            // If user is within 100px of the top, consider them "at top"
            setIsAtTop(scrollPos < 100);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Initial and Live Fetching
    const { data: initialData, isLoading: isInitialLoading } = useMarketActivityQuery({
        variables: { id: marketId!, eventId, conditionId, limit: 50, offset: 0 },
        enabled: !!marketId,
    });

    // Handle initial and live updates (Only prepend if user is at the top)
    useEffect(() => {
        if (initialData && initialData.length > 0) {
            setAllActivity(prev => {
                const existingIds = new Set(prev.map(a => a.id));
                const newItems = initialData.filter(item => !existingIds.has(item.id));
                if (newItems.length === 0) return prev;

                // If it's the very first load (prev is empty), ALWAYS populate
                if (prev.length === 0) return newItems;

                // If scrolling history, don't prepend to prevent jumping
                if (!isAtTop) return prev;

                return [...newItems, ...prev];
            });
        }
    }, [initialData, isAtTop]);

    // Intersection Observer for Infinite Scroll
    useEffect(() => {
        if (!hasMore || isFetchingMore || isInitialLoading) return;

        const observer = new IntersectionObserver(
            entries => {
                if (entries[0].isIntersecting) {
                    loadMore();
                }
            },
            { threshold: 0.1, rootMargin: '200px' } // Load 200px before reaching bottom
        );

        const currentTarget = observerTarget.current;
        if (currentTarget) {
            observer.observe(currentTarget);
        }

        return () => {
            if (currentTarget) observer.unobserve(currentTarget);
        };
    }, [hasMore, isFetchingMore, isInitialLoading, allActivity.length]);

    const loadMore = async () => {
        if (!hasMore || isFetchingMore) return;

        setIsFetchingMore(true);
        try {
            // Use timestamp-based pagination
            const oldestItem = allActivity[allActivity.length - 1];
            // If we have items, fetch older ones. If not, this shouldn't really be called but we'll fetch from now.
            const endTimestamp = oldestItem ? Math.floor(oldestItem.timestamp / 1000) - 1 : undefined;

            let url = `/api/markets/${marketId}/activity?eventId=${eventId || ''}&conditionId=${conditionId || ''}&limit=50`;
            if (endTimestamp) url += `&end=${endTimestamp}`;

            const res = await fetch(url);
            if (res.ok) {
                const newData = await res.json();
                if (!newData || newData.length === 0) {
                    setHasMore(false);
                } else {
                    if (newData.length < 50) setHasMore(false);

                    setAllActivity(prev => {
                        const existingIds = prev.map(a => a.id);
                        const uniqueNew = newData.filter((item: any) => !existingIds.includes(item.id));

                        if (uniqueNew.length === 0) {
                            // If we fetched but found nothing new, we might be at the end
                            setHasMore(false);
                            return prev;
                        }

                        return [...prev, ...uniqueNew];
                    });
                }
            } else {
                setHasMore(false);
            }
        } catch (e) {
            console.error('Failed to fetch more activity:', e);
            setHasMore(false);
        } finally {
            // Smaller delay for better responsiveness
            setTimeout(() => setIsFetchingMore(false), 200);
        }
    };

    const filtered = allActivity.filter(a => filter === 'all' || a.side === filter);

    return (
        <div className="space-y-6">
            {/* Activity Header with Filters and Live Indicator */}
            <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                    {['all', 'BUY', 'SELL'].map((f) => (
                        <button
                            key={f}
                            onClick={() => setFilter(f as any)}
                            className={cn(
                                "px-4 py-1.5 rounded-full text-[12px] font-bold transition-all border",
                                filter === f
                                    ? "bg-surge-purple/10 border-surge-purple text-surge-purple shadow-[0_0_12px_rgba(168,85,247,0.2)]"
                                    : "bg-white/[0.03] border-white/5 text-[#71717A] hover:text-[#C4C7CC] hover:bg-white/[0.06]"
                            )}
                        >
                            {f === 'all' ? 'All' : f === 'BUY' ? 'Buys' : 'Sells'}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-1.5 px-3 py-1 bg-white/[0.03] rounded-full border border-white/5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444] animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.5)]" />
                    <span className="text-[10px] font-black text-[#EF4444] tracking-widest uppercase">Live</span>
                </div>
            </div>

            {/* Activity List */}
            <div className="space-y-0 divide-y divide-white/[0.04]">
                {isInitialLoading && allActivity.length === 0 ? (
                    <ActivitySkeleton />
                ) : filtered.length === 0 ? (
                    <div className="py-20 text-center text-[#71717A] text-[13px] border border-dashed border-white/5 rounded-2xl bg-white/[0.01]">
                        No activity found
                    </div>
                ) : (
                    <>
                        {filtered.map((item) => (
                            <div key={item.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 py-4 group hover:bg-white/[0.01] transition-all px-2 rounded-xl">
                                {/* Status Icon */}
                                <div className={cn(
                                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-transform group-hover:scale-105",
                                    item.side === 'BUY'
                                        ? "bg-[#22C55E]/10 border-[#22C55E]/20 text-[#22C55E]"
                                        : "bg-[#F59E0B]/10 border-[#F59E0B]/20 text-[#F59E0B]"
                                )}>
                                    {item.side === 'BUY' ? <ArrowUp size={14} strokeWidth={3} /> : <ArrowDown size={14} strokeWidth={3} />}
                                </div>

                                {/* Activity Text */}
                                <div className="min-w-0">
                                    <div className="text-[13px] leading-relaxed">
                                        <span className="font-bold text-[#F4F4F5] hover:text-white cursor-pointer transition-colors">
                                            {item.userName || (item.userAddress ? `${item.userAddress.slice(0, 6)}...${item.userAddress.slice(-4)}` : 'Anonymous')}
                                        </span>
                                        <span className="text-[#71717A] mx-1.5">{item.side === 'BUY' ? 'bought' : 'sold'}</span>
                                        <span className="font-bold text-[#F4F4F5]">{Math.abs(Math.round(item.size)).toLocaleString()}</span>
                                        <span className={cn(
                                            "font-black mx-1.5",
                                            item.outcome?.toLowerCase() === 'yes' ? "text-[#22C55E]" : "text-[#EF4444]"
                                        )}>
                                            {item.outcome}
                                        </span>
                                        {item.candidate && (
                                            <>
                                                <span className="text-[#71717A] mr-1.5">for</span>
                                                <span className="font-bold text-[#F4F4F5]">{item.candidate}</span>
                                            </>
                                        )}
                                        <span className="text-[#71717A] mx-1.5">at</span>
                                        <span className="text-[#A1A1AA] font-medium">{(item.price * 100).toFixed(1)}¢</span>
                                        <span className="text-[#71717A] ml-2 opacity-60">(${Math.round(item.usdcSize).toLocaleString()})</span>
                                    </div>
                                </div>

                                {/* Time */}
                                <div className="text-right shrink-0">
                                    <span className="text-[11px] font-bold text-[#71717A] lowercase tracking-tighter">
                                        {formatDistanceToNow(item.timestamp, { addSuffix: false }).replace('about ', '').replace('minutes', 'm').replace('minute', 'm').replace('hours', 'h').replace('hour', 'h').replace('seconds', 's').replace('second', 's').replace('less than a m', '1m')} ago
                                    </span>
                                </div>
                            </div>
                        ))}

                        {/* Infinite Scroll Sentinel (Invisible) */}
                        <div ref={observerTarget} className="h-4" />
                    </>
                )}
            </div>
        </div>
    );
}
