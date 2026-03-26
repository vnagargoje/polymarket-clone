import { useInfiniteQuery } from '@tanstack/react-query';

import { getMarkets } from '~/services/api/markets';
import { useStore } from '~/stores/useStore';
import { MarketCard } from '~/components/market/market-card';
import { MarketCardSkeleton } from '~/components/skeleton/market-card-skeleton';
import { AlertCircle } from 'lucide-react';
import { Button } from '~/components/ui/button';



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
                limit: 150,
                offset: pageParam as number,
                category: filter.category || undefined,
                search: filter.search || undefined,
                sortBy: filter.sortBy || undefined,
            }),
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            if (!lastPage || !lastPage.data || lastPage.data.length < 70) return undefined;
            return allPages.length * 70; // Next offset
        },
        staleTime: 1000,
        refetchInterval: 3000,
    });

    return (
        <main className="container max-w-screen-xl mx-auto py-6 px-4 md:px-6 lg:px-8">
            {status === 'pending' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {Array.from({ length: 12 }).map((_, i) => (
                        <MarketCardSkeleton key={i} />
                    ))}
                </div>
            ) : status === 'error' ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <AlertCircle className="h-10 w-10 text-destructive mb-4" />
                    <h3 className="text-lg font-semibold">Error fetching markets</h3>
                    <p className="text-muted-foreground mb-4">{(error as Error).message}</p>
                    <Button onClick={() => refetch()}>Try Again</Button>
                </div>
            ) : (
                <>
                    <div className="flex items-center gap-2 mb-6">
                        <h2 className="text-xl font-bold text-white">All markets</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
                        {data.pages.map((page) =>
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
                        <div className="flex justify-center pb-8">
                            <Button
                                variant="outline"
                                onClick={() => fetchNextPage()}
                                disabled={isFetchingNextPage}
                                className="bg-[#1e2428] border-border/20 text-foreground hover:bg-[#242b32] hover:text-foreground h-10 px-6 font-medium"
                            >
                                {isFetchingNextPage ? 'Loading...' : 'Show more markets'}
                            </Button>
                        </div>
                    )}

                    {!hasNextPage && data.pages[0].data.length > 0 && (
                        <p className="text-center text-muted-foreground text-sm mt-8 pb-8">
                            You&apos;ve reached the end of the list.
                        </p>
                    )}
                    {data.pages[0].data.length === 0 && (
                        <div className="text-center py-20">
                            <p className="text-muted-foreground">No markets found.</p>
                        </div>
                    )}
                </>
            )}
        </main>
    );
}
