import { Skeleton } from '~/components/ui/skeleton';

export function MarketPageSkeleton() {
    return (
        <main className="container max-w-screen-xl mx-auto py-8 px-4 md:px-6 lg:px-8 relative">
            <div className="min-h-screen">
                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Main Column */}
                    <div className="flex-1 min-w-0 space-y-6">
                        {/* Back Link Skeleton */}
                        <div className="flex items-center gap-2 mb-2">
                             <Skeleton className="h-4 w-4 rounded" />
                             <Skeleton className="h-4 w-24" />
                        </div>

                        {/* High-Fidelity Header Skeleton */}
                        <div className="flex items-start gap-4 py-6">
                            <Skeleton className="w-[76px] h-[76px] rounded-[18px] shrink-0" />
                            <div className="flex flex-col gap-3 flex-1 pt-1">
                                <Skeleton className="h-8 w-3/4 max-w-2xl" />
                                <div className="flex items-center gap-3">
                                    <Skeleton className="h-7 w-20 rounded-lg" />
                                    <Skeleton className="h-7 w-20 rounded-lg" />
                                    <Skeleton className="h-4 w-40" />
                                </div>
                            </div>
                        </div>

                        {/* Chart Area Skeleton */}
                        <div className="space-y-6">
                            <div className="bg-[#161a24] border border-white/5 rounded-2xl p-6 shadow-2xl h-[450px] flex flex-col">
                                <div className="flex justify-between items-center mb-8">
                                    <Skeleton className="h-6 w-40" />
                                    <div className="flex gap-2">
                                        <Skeleton className="h-8 w-8 rounded-xl" />
                                        <Skeleton className="h-8 w-8 rounded-xl" />
                                        <Skeleton className="h-8 w-32 rounded-xl" />
                                    </div>
                                </div>
                                <div className="flex-1 flex flex-col justify-center gap-8 px-2">
                                    {/* Simulated Line Chart Skeletons */}
                                    <div className="relative h-[200px] w-full">
                                        <Skeleton className="absolute top-[20%] left-0 w-full h-[2px] opacity-40" />
                                        <Skeleton className="absolute top-[45%] left-0 w-full h-[2px] opacity-20" />
                                        <Skeleton className="absolute top-[70%] left-0 w-full h-[2px] opacity-10" />
                                        
                                        {/* Squiggly line approximations */}
                                        <div className="absolute inset-0 flex items-center">
                                            <div className="flex w-full items-end gap-1 h-32">
                                                {Array.from({ length: 40 }).map((_, i) => (
                                                    <Skeleton 
                                                        key={i} 
                                                        className="w-full h-[2px] rounded-full" 
                                                        style={{ 
                                                            marginBottom: `${Math.sin(i * 0.5) * 20 + 40}%`,
                                                            opacity: 0.3 + (Math.random() * 0.4)
                                                        }} 
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Info Cards Skeleton */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="bg-[#161a24] border border-white/5 rounded-2xl h-[300px] p-6">
                                    <Skeleton className="h-6 w-32 mb-4" />
                                    <div className="space-y-3">
                                        <Skeleton className="h-4 w-full" />
                                        <Skeleton className="h-4 w-full" />
                                        <Skeleton className="h-4 w-2/3" />
                                    </div>
                                </div>
                                <div className="bg-[#161a24] border border-white/5 rounded-2xl h-[300px] p-6">
                                    <Skeleton className="h-6 w-32 mb-4" />
                                    <div className="space-y-3">
                                        <Skeleton className="h-4 w-full" />
                                        <Skeleton className="h-4 w-full" />
                                        <Skeleton className="h-4 w-2/3" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Right Column (Sidebar) */}
                    <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0">
                         <div className="rounded-[16px] border border-[#2D2D2D]/60 bg-[#161a24] h-[600px] p-5 space-y-6">
                            <div className="flex gap-6 border-b border-white/5 pb-2">
                                <Skeleton className="h-5 w-12" />
                                <Skeleton className="h-5 w-12" />
                            </div>
                            <div className="space-y-4">
                                <Skeleton className="h-10 w-full rounded-xl" />
                                <div className="grid grid-cols-2 gap-3">
                                    <Skeleton className="h-20 rounded-xl" />
                                    <Skeleton className="h-20 rounded-xl" />
                                </div>
                            </div>
                            <div className="space-y-3 mt-auto">
                                <Skeleton className="h-11 w-full rounded-xl" />
                                <Skeleton className="h-4 w-full" />
                            </div>
                         </div>
                    </div>
                </div>
            </div>
        </main>
    );
}
