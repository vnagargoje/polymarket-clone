import React from 'react';
import { Link } from 'react-router';
import { Card } from '~/components/ui/card';
import { cn } from '~/utils/utils';
import { useRelatedMarketsQuery } from '~/hooks/queries/markets';

interface RelatedMarket {
    id: string;
    slug: string;
    question: string;
    price: number;
    volume: number;
    image?: string;
}

export function RelatedMarkets({
    marketId,
    eventId
}: {
    marketId: string;
    eventId?: string;
}) {
    const { data: related, isLoading } = useRelatedMarketsQuery({
        variables: { id: marketId, eventId },
        enabled: !!marketId,
    });

    if (isLoading) {
        return (
            <Card className="border-[#2D2D2D]/60 bg-[#161a24] overflow-hidden rounded-[16px] animate-pulse">
                <div className="px-5 py-4 border-b border-[#2D2D2D]/30 h-[50px] bg-white/5" />
                <div className="p-0 divide-y divide-[#2D2D2D]/30">
                    {[1, 2, 3, 4].map(i => (
                        <div key={i} className="px-5 py-4 h-[60px] bg-white/[0.02]" />
                    ))}
                </div>
            </Card>
        );
    }

    if (!related || related.length === 0) return null;

    return (
        <Card className="border-[#2D2D2D]/40 shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[16px]">
            {/* Header */}
            <div className="px-6 py-4 bg-[#0e1116] border-b border-white/[0.03]">
                <h3 className="text-[10px] font-black uppercase tracking-[0.15em] text-[#71717A]">
                    Related Markets
                </h3>
            </div>

            {/* List */}
            <div className="divide-y divide-white/[0.03]">
                {related.map((market: RelatedMarket) => {
                    const probability = Math.round(market.price * 100);

                    // High-fidelity Price Chip Color mapping
                    // Green: > 60%, Amber: 40-60%, Red: < 40%
                    const chipStyle = probability > 60
                        ? "bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20"
                        : probability >= 40
                            ? "bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/20"
                            : "bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20";

                    return (
                        <Link
                            key={market.id}
                            to={`/event/${market.slug || market.id}`}
                            className="px-6 py-4 flex items-center justify-between hover:bg-white/[0.02] transition-all group cursor-pointer"
                        >
                            {/* Market Title */}
                            <span className="text-[14px] font-bold text-[#F4F4F5] group-hover:text-white transition-colors truncate pr-4 leading-tight tracking-tight">
                                {market.question}
                            </span>

                            {/* Probability Chip */}
                            <div className={cn(
                                "shrink-0 min-w-[54px] text-center px-2 py-1.5 rounded-lg text-[13px] font-black border transition-all group-hover:scale-105",
                                chipStyle
                            )}>
                                {probability}%
                            </div>
                        </Link>
                    );
                })}
            </div>
        </Card>
    );
}





// import React from 'react';
// import { Link } from 'react-router';
// import { Card } from '~/components/ui/card';
// import { cn } from '~/utils/utils';
// import { useRelatedMarketsQuery } from '~/hooks/queries/markets';

// interface RelatedMarket {
//     id: string;
//     slug: string;
//     question: string;
//     price: number;
//     volume: number;
//     image?: string;
//     groupItemTitle?: string;
// }

// export function RelatedMarkets({
//     marketId,
//     eventId
// }: {
//     marketId: string;
//     eventId?: string;
// }) {
//     const { data: related, isLoading } = useRelatedMarketsQuery({
//         variables: { id: marketId, eventId },
//         enabled: !!marketId,
//     });

//     if (isLoading) {
//         return (
//             <Card className="border-[#2D2D2D]/60 bg-[#161a24] overflow-hidden rounded-[16px] animate-pulse">
//                 <div className="px-5 py-4 border-b border-[#2D2D2D]/30 h-[50px] bg-white/5" />
//                 <div className="p-0 divide-y divide-[#2D2D2D]/30">
//                     {[1, 2, 3, 4].map(i => (
//                         <div key={i} className="px-5 py-4 h-[60px] bg-white/[0.02]" />
//                     ))}
//                 </div>
//             </Card>
//         );
//     }

//     if (!related || related.length === 0) return null;

//     return (
//         <Card className="border-[#2D2D2D]/40 shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[16px]">
//             {/* Header */}
//             <div className="px-6 py-4 bg-[#0e1116] border-b border-white/[0.03]">
//                 <h3 className="text-[10px] font-black uppercase tracking-[0.15em] text-[#71717A]">
//                     Related Markets
//                 </h3>
//             </div>

//             {/* List */}
//             <div className="divide-y divide-white/[0.03]">
//                 {related.map((market: RelatedMarket) => {
//                     const probability = Math.round(market.price * 100);

//                     // High-fidelity Price Chip Color mapping
//                     // Green: > 60%, Amber: 40-60%, Red: < 40%
//                     const chipStyle = probability > 60
//                         ? "bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20"
//                         : probability >= 40
//                             ? "bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/20"
//                             : "bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20";

//                     return (
//                         <Link
//                             key={market.id}
//                             to={`/market/${market.slug || market.id}`}
//                             className="px-6 py-4 flex items-center justify-between hover:bg-white/[0.02] transition-all group cursor-pointer h-[72px]"
//                         >
//                             {/* Market Title */}
//                             <div className="flex-1 min-w-0 pr-4">
//                                 <span className="text-[14px] font-bold text-[#F4F4F5] group-hover:text-white transition-colors line-clamp-2 leading-tight tracking-tight">
//                                     {market.question}
//                                 </span>
//                             </div>

//                             {/* Probability and Subtitle */}
//                             <div className="flex flex-col items-end shrink-0 gap-0.5">
//                                 <span className={cn(
//                                     "text-[18px] font-black tracking-tighter leading-none",
//                                     probability > 60 ? "text-[#22C55E]" :
//                                         probability >= 40 ? "text-[#F59E0B]" : "text-[#EF4444]"
//                                 )}>
//                                     {probability}%
//                                 </span>
//                                 {market.groupItemTitle && (
//                                     <span className="text-[11px] font-bold text-[#71717A] group-hover:text-[#94A3B8] transition-colors truncate max-w-[120px] text-right">
//                                         {market.groupItemTitle}
//                                     </span>
//                                 )}
//                             </div>
//                         </Link>
//                     );
//                 })}
//             </div>
//         </Card>
//     );
// }
