import { Skeleton } from '~/components/ui/skeleton';

export function MarketSidebarSkeleton() {
    return (
        <aside className="w-[260px] flex-shrink-0 flex flex-col h-[calc(100vh-160px)] sticky top-40 lg:block hidden">
            <div className="flex flex-col h-full overflow-y-auto pr-4 gap-1">
                {/* 'All' Selection Skeleton */}
                <div className="flex items-center justify-between px-4 py-3 rounded-2xl mb-4 bg-white/5 border border-white/10">
                    <div className="flex items-center gap-3">
                        <Skeleton className="w-[18px] h-[18px] rounded-md" />
                        <Skeleton className="h-4 w-20" />
                    </div>
                    <Skeleton className="h-3 w-8" />
                </div>

                {/* Timeframe Group Skeleton */}
                <div className="mb-6">
                    <div className="flex items-center justify-between px-4 mb-3">
                        <Skeleton className="h-2 w-16" />
                        <div className="w-12 h-px bg-white/5" />
                    </div>
                    <div className="space-y-1">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={`time-${i}`} className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/[0.02]">
                                <div className="flex items-center gap-3">
                                    <Skeleton className="w-[16px] h-[16px] rounded-full" />
                                    <Skeleton className="h-3 w-16" />
                                </div>
                                <Skeleton className="h-2 w-6" />
                            </div>
                        ))}
                    </div>
                </div>

                {/* Topics / Sub-categories Skeleton */}
                <div className="mb-6">
                    <div className="flex items-center justify-between px-4 mb-3">
                        <Skeleton className="h-2 w-24" />
                        <div className="w-12 h-px bg-white/5" />
                    </div>
                    <div className="space-y-1">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <div key={`topic-${i}`} className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/[0.02]">
                                <div className="flex items-center gap-3">
                                    <Skeleton className="w-[20px] h-[20px] rounded-full" />
                                    <Skeleton className="h-3 w-24" />
                                </div>
                                <div className="flex items-center gap-2">
                                    <Skeleton className="w-4 h-4 rounded" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </aside>
    );
}
