import { Skeleton } from '~/components/ui/skeleton';

export function MarketCardSkeleton() {
    return (
        <div className="h-full min-h-[340px] flex flex-col bg-[#16171d] border border-border/40 rounded-3xl overflow-hidden relative shadow-xl">
            {/* Header */}
            <div className="p-5 flex gap-4 items-start">
                <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-3 w-1/3" />
                </div>
            </div>

            {/* Content Area */}
            <div className="px-5 pb-4 flex-1 space-y-6">
                {/* Simulated Outcomes or Probability */}
                <div className="space-y-3">
                    <div className="flex justify-between items-end">
                        <div className="space-y-1">
                            <Skeleton className="h-2 w-16" />
                            <Skeleton className="h-8 w-24" />
                        </div>
                        <Skeleton className="h-12 w-24 rounded-lg" />
                    </div>
                </div>

                {/* Buttons */}
                <div className="flex gap-3">
                    <Skeleton className="h-11 flex-1 rounded-xl" />
                    <Skeleton className="h-11 flex-1 rounded-xl" />
                </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 mt-auto border-t border-white/5 bg-white/[0.02] flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Skeleton className="h-3 w-3 rounded-full" />
                    <Skeleton className="h-3 w-20" />
                </div>
                <div className="flex items-center gap-2">
                    <Skeleton className="h-3 w-3 rounded-full" />
                    <Skeleton className="h-3 w-24" />
                </div>
            </div>
        </div>
    );
}
