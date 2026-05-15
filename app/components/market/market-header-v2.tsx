import { cn, formatNumber, formatCent } from '~/utils/utils';

interface MarketHeaderV2Props {
    title: string;
    subtitle?: string;
    image?: string;
    yesPrice?: number;
    noPrice?: number;
    yesChange?: number;
    volume?: number;
    liquidity?: number;
    traders?: number;
    closingDate?: string;
    yesLabel?: string;
    noLabel?: string;
    isBinary?: boolean;
    isRecurring?: boolean;
    onVote?: (side: 'yes' | 'no') => void;
    priceToBeat?: number;
    assetPrice?: number;
}

export function MarketHeaderV2({
    title,
    subtitle,
    image,
    yesPrice = 0.5,
    noPrice = 0.5,
    yesChange = 0,
    volume = 0,
    liquidity = 0,
    traders = 0,
    closingDate = '---',
    yesLabel = 'YES',
    noLabel = 'NO',
    isBinary = false,
    isRecurring = false,
    onVote,
    priceToBeat,
    assetPrice
}: MarketHeaderV2Props) {
    const yesCents = formatCent(yesPrice, isRecurring);
    const noCents = formatCent(noPrice, isRecurring);
    const isPositive = yesChange >= 0;

    // Asset price comparison
    const priceDiff = assetPrice && priceToBeat ? assetPrice - priceToBeat : 0;
    const isPriceUp = priceDiff >= 0;

    return (
        <div className="flex flex-col gap-6 py-6 select-none animate-in fade-in slide-in-from-top-3 duration-700">
            <div className="flex items-start gap-4">
                {/* Left: Image */}
                {image && (
                    <div className="w-[76px] h-[76px] rounded-[18px] bg-[#1a1e23] border border-white/[0.08] shadow-[0_4px_20px_rgba(0,0,0,0.4)] shrink-0 flex items-center justify-center overflow-hidden transition-transform hover:scale-105 duration-500 group">
                        <img
                            src={image}
                            alt={title}
                            className="w-full h-full object-cover group-hover:brightness-110 transition-all"
                        />
                    </div>
                )}

                {/* Right: Content Column */}
                <div className="flex flex-col gap-1 pt-0.5">
                    <h1 className="font-bold leading-[1.2] text-white text-[22px] md:text-[28px] tracking-tight max-w-4xl drop-shadow-sm">
                        {title}
                    </h1>

                    {subtitle && (
                        <p className="text-[#8D949E] text-[14px] md:text-[16px] font-medium tracking-tight">
                            {subtitle}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-1.5">
                        {/* YES/NO Pills */}
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => onVote?.('yes')}
                                className="group flex items-center gap-2 bg-[#061d11] border border-[#14532D]/40 hover:border-[#22C55E]/50 hover:bg-[#082a18] transition-all px-2.5 py-1 rounded-lg active:scale-95"
                            >
                                <span className="text-[11px] font-black tracking-tight text-[#22C55E] uppercase">{yesLabel}</span>
                                <span className="text-[13px] font-black text-[#22C55E] tracking-tight">{yesCents}¢</span>
                                <span className={cn(
                                    "text-[10px] font-bold text-[#22C55E]/70",
                                    !isPositive && "text-[#EF4444]/70"
                                )}>
                                    {isPositive ? '+' : ''}{yesChange}%
                                </span>
                            </button>

                            <button
                                onClick={() => onVote?.('no')}
                                className="group flex items-center gap-2 bg-[#1e0a0a] border border-[#7F1D1D]/40 hover:border-[#EF4444]/50 hover:bg-[#2e0f0f] transition-all px-2.5 py-1 rounded-lg active:scale-95"
                            >
                                <span className="text-[11px] font-black tracking-tight text-[#EF4444] uppercase">{noLabel}</span>
                                <span className="text-[13px] font-black text-[#EF4444] tracking-tight">{noCents}¢</span>
                            </button>
                        </div>

                        {/* Dot Separator */}
                        <span className="text-white/10 text-[12px] mx-0.5">•</span>

                        {/* Inline Stats */}
                        <div className="flex items-center gap-3 text-[12px] font-medium text-[#8D949E] tracking-tight">
                            <span className="hover:text-white/80 transition-colors cursor-default">${formatNumber(volume)} vol</span>
                            <span className="hover:text-white/80 transition-colors cursor-default">${formatNumber(liquidity)} liq</span>
                            <span className="hover:text-white/80 transition-colors cursor-default">{traders > 0 ? traders.toLocaleString() : '---'} traders</span>
                        </div>

                        {/* Dot Separator */}
                        <span className="text-white/10 text-[12px] mx-0.5">•</span>

                        {/* Closing Date Badge */}
                        <div className="flex items-center gap-1.5 bg-[#0f1115] border border-white/[0.06] rounded-md px-2 py-1 hover:border-white/10 transition-all cursor-default group/badge">
                            <div className="w-1 h-1 rounded-full bg-[#f4ac1c] shadow-[0_0_6px_#f4ac1c] animate-pulse" />
                            <span className="text-[10px] font-bold text-[#8D949E] group-hover/badge:text-white/70 transition-colors">Closes {closingDate}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Price-based Stats Bar (Polymarket Style) */}
            {priceToBeat && (
                <div className="flex items-center gap-8 bg-[#161a24] border border-white/[0.03] rounded-2xl px-6 py-4 shadow-xl">
                    <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-black uppercase tracking-[0.15em] text-[#616880]">Price To Beat</span>
                        <span className="text-[20px] font-black text-white tabular-nums">${priceToBeat.toLocaleString()}</span>
                    </div>
                    <div className="h-8 w-px bg-white/[0.05]" />
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black uppercase tracking-[0.15em] text-[#616880]">Asset Price</span>
                            {assetPrice && (
                                <span className={cn(
                                    "text-[10px] font-bold px-1.5 py-0.5 rounded-md",
                                    isPriceUp ? "bg-[#22c55e]/10 text-[#22c55e]" : "bg-[#ef4444]/10 text-[#ef4444]"
                                )}>
                                    {isPriceUp ? '▲' : '▼'} ${Math.abs(priceDiff).toLocaleString()}
                                </span>
                            )}
                        </div>
                        <span className={cn(
                            "text-[20px] font-black tabular-nums",
                            assetPrice ? (isPriceUp ? "text-[#22c55e]" : "text-[#ef4444]") : "text-white"
                        )}>
                            {assetPrice ? `$${assetPrice.toLocaleString()}` : '---'}
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
