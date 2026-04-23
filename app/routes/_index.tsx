import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getMarkets } from '~/services/api/markets';
import { useStore } from '~/stores/useStore';
import { MarketCard } from '~/components/market/market-card';
import { MarketCardSkeleton } from '~/components/skeleton/market-card-skeleton';
import { AlertCircle, Activity } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { StatsBar } from '~/components/layout/stats-bar';
import { CategoryBar } from '~/components/layout/category-bar';

export default function Home() {
    const { filter } = useStore();
    const shouldLoadRecurringMarkets = true;

    const recurringMarketsQuery = useQuery({
        queryKey: ['markets', 'recurring-live', filter.category, filter.search],
        queryFn: () =>
            getMarkets({
                limit: 8,
                category: filter.category || undefined,
                search: filter.search || undefined,
                marketType: 'recurring-live',
            }),
        enabled: shouldLoadRecurringMarkets,
        staleTime: 30000,
        refetchInterval: 30000,
        refetchIntervalInBackground: false,
    });

    const {
        data,
        error,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        status,
        refetch,
    } = useInfiniteQuery({
        queryKey: ['markets', filter],
        queryFn: ({ pageParam = 0 }) =>
            getMarkets({
                limit: 36,
                offset: pageParam as number,
                category: filter.category || undefined,
                search: filter.search || undefined,
                sortBy: filter.sortBy || undefined,
            }),
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            if (!lastPage || !lastPage.data || lastPage.data.length < 36) return undefined;
            // Check meta if available
            if (lastPage.meta && lastPage.meta.hasMore === false) return undefined;
            return allPages.length * 36; // Next offset
        },
        staleTime: 15000,
        refetchInterval: 30000,
        refetchIntervalInBackground: false,
    });

    const recurringMarkets = recurringMarketsQuery.data?.data ?? [];
    const recurringMarketIds = useMemo(() => new Set(recurringMarkets.map((market) => market.id)), [recurringMarkets]);
    const visibleMarketPages = useMemo(
        () => data?.pages.map((page) => ({
            ...page,
            data: page.data.filter((market) => !recurringMarketIds.has(market.id)),
        })) ?? [],
        [data?.pages, recurringMarketIds]
    );
    const visibleMarketCount = visibleMarketPages.reduce((count, page) => count + page.data.length, 0);
    const totalVisibleCount = visibleMarketCount + recurringMarkets.length;

    return (
        <div className="min-h-screen bg-[#0d0e12]">
            <StatsBar />
            <CategoryBar />

            <main className="container max-w-screen-xl mx-auto py-10 px-4 md:px-6 lg:px-8">
                {status === 'pending' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                        {Array.from({ length: 12 }).map((_, i) => (
                            <MarketCardSkeleton key={i} />
                        ))}
                    </div>
                ) : status === 'error' ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                        <AlertCircle className="h-10 w-10 text-destructive mb-4" />
                        <h3 className="text-lg font-semibold text-foreground">Error fetching markets</h3>
                        <p className="text-muted-foreground mb-4">{(error as Error).message}</p>
                        <Button onClick={() => refetch()} className="bg-surge-purple hover:bg-surge-purple/90">Try Again</Button>
                    </div>
                ) : (
                    <>
                        {(recurringMarketsQuery.isPending || recurringMarkets.length > 0) && (
                            <section className="mb-10">
                                <div className="flex items-end justify-between gap-4 mb-4">
                                    <div>
                                        <p className="text-[11px] uppercase tracking-[0.2em] text-surge-gold font-black mb-1">Live Feed</p>
                                        <h2 className="text-2xl font-black tracking-tight text-foreground">
                                            {filter.search ? 'Recurring Matches' : 'Recurring Markets'}
                                        </h2>
                                        <p className="text-sm text-muted-foreground max-w-2xl">
                                            Active recurring markets sourced from the Gamma markets feed so newly rotating contracts surface without waiting for the general event feed.
                                        </p>
                                    </div>
                                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                                        Refreshes every 15s
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-10">
                                    {recurringMarketsQuery.isPending
                                        ? Array.from({ length: 4 }).map((_, index) => <MarketCardSkeleton key={`recurring-skeleton-${index}`} />)
                                        : recurringMarkets.map((market) => <MarketCard key={`recurring-${market.id}`} market={market} />)}
                                </div>
                            </section>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-12 animate-in fade-in duration-700">
                            {visibleMarketPages.map((page) =>
                                page.data.map((market) => (
                                    <MarketCard key={market.id} market={market} />
                                ))
                            )}
                            {isFetchingNextPage && (
                                <>
                                    {Array.from({ length: 4 }).map((_, i) => (
                                        <MarketCardSkeleton key={`skeleton-${i}`} />
                                    ))}
                                </>
                            )}
                        </div>

                        {hasNextPage && (
                            <div className="flex justify-center pb-12">
                                <Button
                                    onClick={() => fetchNextPage()}
                                    disabled={isFetchingNextPage}
                                    className="bg-surge-purple/10 border border-surge-purple/30 text-surge-purple hover:bg-surge-purple/20 h-12 px-8 font-bold rounded-xl transition-all"
                                >
                                    {isFetchingNextPage ? 'Loading...' : 'Load More Markets'}
                                </Button>
                            </div>
                        )}

                        {!hasNextPage && totalVisibleCount > 0 && (
                            <p className="text-center text-muted-foreground/60 text-sm mt-8 pb-12 font-medium">
                                — You've explored all active markets —
                            </p>
                        )}
                        {totalVisibleCount === 0 && (
                            <div className="text-center py-32">
                                <Activity className="w-12 h-12 text-muted-foreground/20 mx-auto mb-4" />
                                <p className="text-muted-foreground font-bold">No markets found for this criteria.</p>
                            </div>
                        )}
                    </>
                )}
            </main>
        </div>
    );
}

