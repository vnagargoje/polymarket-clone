import { Skeleton } from '~/components/ui/skeleton';

export function MarketCardSkeleton() {
    return (
        <div className="h-full bg-[#1e2428] border border-border/10 rounded-xl overflow-hidden relative">
            {/* Header */}
            <div className="p-4 flex gap-3 items-start">
                <Skeleton className="w-10 h-10 rounded-sm shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                </div>
            </div>

            {/* Outcomes List */}
            <div className="mt-auto px-4 pb-4 space-y-2">
                {[1, 2].map((i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-1">
                        <div className="flex items-center justify-between flex-1">
                            <Skeleton className="h-4 w-24" />
                            <Skeleton className="h-4 w-8" />
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                            <Skeleton className="h-7 w-12 rounded" />
                            <Skeleton className="h-7 w-12 rounded" />
                        </div>
                    </div>
                ))}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 flex items-center justify-between border-t border-border/20 bg-muted/5">
                <Skeleton className="h-3 w-16" />
                <div className="flex gap-2">
                    <Skeleton className="h-3 w-3 rounded-full" />
                    <Skeleton className="h-3 w-3 rounded-full" />
                </div>
            </div>
        </div>
    );
}
