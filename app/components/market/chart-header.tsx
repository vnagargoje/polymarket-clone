import { CandlestickChart, LineChart, Zap } from 'lucide-react';
import { cn } from '~/utils/utils';
import type { ChartInterval } from './multi-outcome-chart';
import type { OHLCPoint } from '~/services/api/prices';

export type ChartTab = 'candlestick' | 'asset' | 'probability' | 'my-activity';

interface ChartHeaderProps {
    activeTab: ChartTab;
    onTabChange: (tab: ChartTab) => void;
    interval: ChartInterval;
    onIntervalChange: (v: ChartInterval) => void;
    hasAsset?: boolean;
    assetLabel?: string;
    yesPrice?: number;
    noPrice?: number;
    hoveredOhlc?: OHLCPoint | null;
    viewMode?: 'multi' | 'single';
    onViewModeChange?: (mode: 'multi' | 'single') => void;
    activeOutcomeName?: string;
}

export function ChartHeader({
    activeTab,
    onTabChange,
    interval,
    onIntervalChange,
    hasAsset,
    assetLabel,
    yesPrice,
    noPrice,
    hoveredOhlc,
    viewMode = 'multi',
    onViewModeChange,
    activeOutcomeName
}: ChartHeaderProps) {
    const isAssetView = activeTab === 'candlestick' || activeTab === 'asset';

    return (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-8 border-b border-white/[0.04]">
            {/* ── Left Side: Legend ── */}
            <div className="flex flex-col gap-1.5">
                {activeTab === 'probability' ? (
                    <div className="flex flex-wrap items-center gap-4">
                        <div className="flex flex-col gap-0.5">
                            <span className="text-[10px] font-black uppercase tracking-[0.25em] text-[#8D949E] opacity-70">
                                {viewMode === 'multi' ? 'Probability Chart' : (activeOutcomeName || 'Outcome Detail')}
                            </span>
                            {(yesPrice !== undefined && noPrice !== undefined) && (
                                <div className="flex items-center gap-2 mt-0.5">
                                    <span className="text-[18px] font-black text-[#22C55E] tracking-tight">
                                        {parseFloat(yesPrice.toFixed(1))}% <span className="text-[10px] font-black uppercase ml-0.5 opacity-50">YES</span>
                                    </span>
                                    <span className="text-white/10 font-light mx-1">|</span>
                                    <span className="text-[18px] font-black text-[#EF4444] tracking-tight">
                                        {parseFloat(noPrice.toFixed(1))}% <span className="text-[10px] font-black uppercase ml-0.5 opacity-50">NO</span>
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                ) : isAssetView ? (
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black text-[#8D949E] uppercase tracking-[0.25em] opacity-70">
                                {activeTab === 'candlestick' ? 'Price Chart' : 'Underlying Asset'}
                            </span>
                        </div>
                        {hoveredOhlc && (
                            <div className="flex items-center gap-4 mt-1">
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-white/20">O</span>
                                    <span className="text-[13px] font-black text-white">{hoveredOhlc.open.toLocaleString()}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-white/20">H</span>
                                    <span className="text-[13px] font-black text-[#22C55E]">{hoveredOhlc.high.toLocaleString()}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-white/20">L</span>
                                    <span className="text-[13px] font-black text-[#EF4444]">{hoveredOhlc.low.toLocaleString()}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-white/20">C</span>
                                    <span className="text-[13px] font-black text-white">{hoveredOhlc.close.toLocaleString()}</span>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#6366f1]/10 border border-[#6366f1]/20">
                        <Zap size={13} className="text-[#6366f1] fill-[#6366f1]" />
                        <span className="text-[11px] font-black uppercase tracking-[0.15em] text-[#6366f1]">
                            Your Trading Activity
                        </span>
                    </div>
                )}
            </div>

            {/* ── Right Side: Controls ── */}
            <div className="flex items-center gap-3">
                {/* View Toggles */}
                <div className="h-[38px] flex items-center bg-[#0e1116] border border-[#262d3f] rounded-xl p-1 gap-1 shadow-inner">
                    <button
                        onClick={() => {
                            onTabChange('probability');
                            onViewModeChange?.('multi');
                        }}
                        title="Multi-Outcome View"
                        className={cn(
                            "h-full aspect-square flex items-center justify-center rounded-lg transition-all duration-300",
                            (activeTab === 'probability' && viewMode === 'multi') ? "bg-[#1c2030] text-white shadow-[0_2px_8px_rgba(0,0,0,0.4)]" : "text-[#8D949E]/40 hover:text-white/60"
                        )}
                    >
                        <CandlestickChart size={18} strokeWidth={2.5} />
                    </button>

                    <button
                        onClick={() => {
                            onTabChange('probability');
                            onViewModeChange?.('single');
                        }}
                        title="Single Outcome View"
                        className={cn(
                            "h-full aspect-square flex items-center justify-center rounded-lg transition-all duration-300",
                            (activeTab === 'probability' && viewMode === 'single') ? "bg-[#1c2030] text-white shadow-[0_2px_8px_rgba(0,0,0,0.4)]" : "text-[#8D949E]/40 hover:text-white/60"
                        )}
                    >
                        <LineChart size={18} strokeWidth={2.5} />
                    </button>

                    {/* <button
                        onClick={() => onTabChange('candlestick')}
                        title="Candlestick View"
                        className={cn(
                            "p-2 rounded-lg transition-all duration-300",
                            activeTab === 'candlestick' ? "bg-white/10 text-white shadow-[0_2px_8px_rgba(0,0,0,0.4)]" : "text-[#8D949E]/40 hover:text-white/60"
                        )}
                    >
                        <Coins size={18} strokeWidth={2.5} />
                    </button> */}
                </div>

                {/* Interval Toggles */}
                <div className="h-[38px] flex items-center bg-[#0e1116] border border-[#262d3f] rounded-xl p-1 gap-1 shadow-inner">
                    {(['1h', '6h', '1d', '1w', '1m', 'all'] as ChartInterval[]).map((v) => (
                        <button
                            key={v}
                            onClick={() => onIntervalChange(v)}
                            className={cn(
                                "h-full px-3.5 flex items-center justify-center rounded-lg text-[11px] font-black uppercase tracking-[0.05em] transition-all duration-300",
                                interval === v ? "bg-[#1c2030] text-white shadow-[0_2px_8px_rgba(0,0,0,0.4)]" : "text-[#8D949E]/30 hover:text-white/50"
                            )}
                        >
                            {v === 'all' ? 'MAX' : v.toUpperCase()}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
