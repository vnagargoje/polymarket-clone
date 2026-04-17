import { useInfiniteQuery } from '@tanstack/react-query';

import { getMarkets } from '~/services/api/markets';
import { useStore } from '~/stores/useStore';
import { MarketCard } from '~/components/market/market-card';
import { MarketCardSkeleton } from '~/components/skeleton/market-card-skeleton';
import { AlertCircle, Activity } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { StatsBar } from '~/components/layout/stats-bar';
import { CategoryBar } from '~/components/layout/category-bar';
import { MarketSidebar } from '~/components/market/market-sidebar';
import { MarketSidebarSkeleton } from '~/components/skeleton/market-sidebar-skeleton';
import { MarketSubFilters } from '~/components/market/market-sub-filters';
import { cn } from '~/utils/utils';
import { useMemo } from 'react';

export default function Home() {
    const { filter } = useStore();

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
                timeFilter: filter.timeFilter || undefined,
                assetFilter: filter.assetFilter || undefined,
            }),
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            if (!lastPage || !lastPage.data || lastPage.data.length < 36) return undefined;
            if (lastPage.meta && lastPage.meta.hasMore === false) return undefined;
            return allPages.length * 36;
        },
        staleTime: 2000,
        refetchInterval: 5000,
    });

    // Extract sidebar data from the FIRST page of the unified response
    // This is the single source of truth for both sidebar and cards
    const sidebarData = useMemo(() => {
        if (!data?.pages?.[0]?.sidebar) return null;
        return data.pages[0].sidebar;
    }, [data?.pages]);

    const hasSidebar = !!sidebarData && (
        (sidebarData.timeFilters?.length ?? 0) > 0 ||
        (sidebarData.topicFilters?.length ?? 0) > 0
    );

    // Predict if we should show a sidebar based on the category
    // Trending/All categories (null, empty string, or 'all') typically don't have sidebars
    const expectsSidebar = !!filter.category && filter.category !== 'all';

    const showSidebar = hasSidebar || (status === 'pending' && expectsSidebar);

    // Dynamic grid class based on sidebar presence
    const gridClass = cn(
        "grid grid-cols-1 md:grid-cols-2 gap-6 mb-12",
        showSidebar
            ? "lg:grid-cols-2 xl:grid-cols-3"
            : "lg:grid-cols-3 xl:grid-cols-4"
    );

    return (
        <div className="min-h-screen bg-[#0d0e12]">
            <StatsBar />
            <CategoryBar />

            <div className={cn(
                "container max-w-screen-xl mx-auto py-10 px-4 md:px-6 lg:px-8",
                showSidebar && "flex gap-10"
            )}>
                {/* Sidebar - receives data from unified source */}
                {status === 'pending' && expectsSidebar ? (
                    <MarketSidebarSkeleton />
                ) : (
                    <MarketSidebar sidebarData={sidebarData} />
                )}

                {/* Main Content */}
                <main className="flex-1 min-w-0">
                    <MarketSubFilters sidebarData={sidebarData} />

                    {status === 'pending' ? (
                        <div className={gridClass}>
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
                            <div className={cn(gridClass, "animate-in fade-in duration-700")}>
                                {data.pages.map((page) =>
                                    page.data.map((market) => (
                                        <MarketCard key={market.id} market={market} />
                                    ))
                                )}
                                {isFetchingNextPage && (
                                    <>
                                        {Array.from({ length: 3 }).map((_, i) => (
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

                            {!hasNextPage && data.pages[0].data.length > 0 && (
                                <p className="text-center text-muted-foreground/60 text-sm mt-8 pb-12 font-medium">
                                    — You've explored all active markets —
                                </p>
                            )}
                            {data.pages[0].data.length === 0 && (
                                <div className="text-center py-32">
                                    <Activity className="w-12 h-12 text-muted-foreground/20 mx-auto mb-4" />
                                    <p className="text-muted-foreground font-bold">No markets found for this criteria.</p>
                                </div>
                            )}
                        </>
                    )}
                </main>
            </div>
        </div>
    );
}
