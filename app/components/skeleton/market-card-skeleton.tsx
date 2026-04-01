import { Skeleton } from '~/components/ui/skeleton';

export function MarketCardSkeleton() {
    return (
        <div className="h-full min-h-[300px] bg-[#16171d] border border-border/40 rounded-3xl overflow-hidden relative shadow-xl flex flex-col">
            {/* Header */}
            <div className="p-5 flex gap-4 items-start">
                <Skeleton className="w-10 h-10 rounded-xl shrink-0 bg-white/5" />
                <div className="flex-1 space-y-2 py-1">
                    <Skeleton className="h-4 w-full bg-white/5" />
                    <Skeleton className="h-4 w-3/4 bg-white/5" />
                </div>
            </div>

            {/* Content Area */}
            <div className="px-5 pb-4 flex-1 space-y-4">
                <div className="flex items-center gap-2">
                    <Skeleton className="h-4 w-12 rounded bg-white/5" />
                    <Skeleton className="h-4 w-20 rounded bg-white/5" />
                </div>
                <div className="flex gap-3">
                    <Skeleton className="h-11 flex-1 rounded-xl bg-white/5" />
                    <Skeleton className="h-11 flex-1 rounded-xl bg-white/5" />
                </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 mt-auto border-t border-white/5 bg-white/[0.02] flex items-center justify-between">
                <div className="flex gap-4">
                    <Skeleton className="h-3 w-20 bg-white/5" />
                </div>
                <Skeleton className="h-3 w-16 bg-white/5" />
            </div>
        </div>
    );
}

