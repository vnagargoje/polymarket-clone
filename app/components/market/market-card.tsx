'use client';

import { Link } from 'react-router';
import { useState, useEffect } from 'react';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';
import { Market } from '~/types';
import { motion } from 'framer-motion';
import { formatNumber, cn } from '~/utils/utils';
import { BarChart3, RefreshCw, Gift, Bookmark, Clock } from 'lucide-react';

function ProbabilityRing({ probability }: { probability: number }) {
    const r = 25;
    const stroke = 3;
    const circumference = r * 2 * Math.PI;
    const trackLength = circumference * 0.75;
    const gapLength = circumference * 0.25;

    let color = '#00C098'; // Green
    if (probability < 0.5) {
        color = probability >= 0.2 ? '#FFB22B' : '#E85D5D';
    }

    return (
        <div className="relative flex flex-col items-center justify-center w-[54px] h-[54px] flex-shrink-0">
            <svg className="absolute inset-0 transform rotate-[135deg]" width="54" height="54">
                <circle
                    stroke="rgba(255,255,255,0.1)"
                    fill="transparent"
                    strokeWidth={stroke}
                    strokeDasharray={`${trackLength} ${gapLength}`}
                    strokeLinecap="round"
                    r={r}
                    cx="27"
                    cy="27"
                />
                <circle
                    stroke={color}
                    fill="transparent"
                    strokeWidth={stroke}
                    strokeDasharray={`${probability * trackLength} ${circumference}`}
                    strokeLinecap="round"
                    r={r}
                    cx="27"
                    cy="27"
                />
            </svg>
            <div className="flex flex-col items-center justify-center z-10 pt-[2px]">
                <span className="text-[14px] font-bold text-foreground leading-none">
                    {Math.round(probability * 100)}%
                </span>
                <span className="text-[10px] text-muted-foreground leading-none mt-1">
                    chance
                </span>
            </div>
        </div>
    );
}

interface MarketCardProps {
    market: Market;
    enableLiveUpdates?: boolean;
}

export function MarketCard({ market, enableLiveUpdates = false }: MarketCardProps) {
    const livePrices = useRealTimePrices(enableLiveUpdates ? market.clobTokenIds || [] : []);

    // Merge live prices into outcomes
    const outcomesWithLive = market.outcomes.map(o => {
        const livePrice = o.clobTokenId ? livePrices[o.clobTokenId] : null;
        return livePrice ? { ...o, price: livePrice } : o;
    });

    // Check if it's a binary market (Yes/No)
    const isBinary = outcomesWithLive.length === 2 &&
        outcomesWithLive.some(o => ['yes', 'no'].includes(o.name.toLowerCase()));

    // Filter and sort outcomes for non-binary markets, and slice up to max 5 items
    const outcomesToShow = outcomesWithLive
        .filter(outcome => !outcome.name.startsWith('Person ') && outcome.name !== 'Other' && outcome.name !== 'Driver')
        .sort((a, b) => (b.price || 0) - (a.price || 0))
        .slice(0, 5);

    const yesOutcome = isBinary ? (outcomesWithLive.find(o => o.name.toLowerCase() === 'yes') || outcomesWithLive[0]) : null;
    const probability = yesOutcome ? yesOutcome.price : 0;


    return (
        <motion.div
            whileHover={{ y: -2 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="h-full group"
        >
            <Link to={`/market/${market.id}`} className="block h-full">
                <div className="h-full flex flex-col bg-[#1e2428] hover:bg-[#242b32] border border-border/10 hover:border-border/20 rounded-xl overflow-hidden transition-all duration-300 relative shadow-sm hover:shadow-md">

                    {/* Card Header */}
                    <div className="p-4 flex gap-3 items-start justify-between">
                        <div className="flex gap-3 items-start flex-1 min-w-0">
                            {market.image ? (
                                <img
                                    src={market.image}
                                    alt={market.title}
                                    className="w-10 h-10 rounded-sm object-cover flex-shrink-0"
                                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                                />
                            ) : (
                                <div className="w-10 h-10 rounded-sm bg-muted/20 flex items-center justify-center flex-shrink-0">
                                    <BarChart3 className="w-5 h-5 text-muted-foreground" />
                                </div>
                            )}
                            <h3 className="text-[15px] font-medium leading-normal line-clamp-2 text-foreground/95 group-hover:text-primary transition-colors pr-2">
                                {market.title}
                            </h3>
                        </div>
                        {isBinary && (
                            <div className="flex-shrink-0 ml-1">
                                <ProbabilityRing probability={probability} />
                            </div>
                        )}
                    </div>

                    {/* Outcomes List */}
                    {isBinary ? (
                        <div className="mt-auto px-4 pb-4 flex gap-2">
                            <button
                                className="flex-1 py-2 text-sm font-bold rounded bg-[#2D4F46]/30 text-[#00C098] hover:bg-[#2D4F46]/50 transition-colors border border-[#00C098]/10 text-center"
                                onClick={(e) => {
                                    e.preventDefault();
                                    // Handle Yes click
                                }}
                            >
                                {market.title.toLowerCase().includes('up') ? 'Bet Up' : 'Yes'}
                            </button>
                            <button
                                className="flex-1 py-2 text-sm font-bold rounded bg-[#522929]/30 text-[#E85D5D] hover:bg-[#522929]/50 transition-colors border border-[#E85D5D]/10 text-center"
                                onClick={(e) => {
                                    e.preventDefault();
                                    // Handle No click
                                }}
                            >
                                {market.title.toLowerCase().includes('down') ? 'Bet Down' : 'No'}
                            </button>
                        </div>
                    ) : (
                        <div className="mt-auto px-4 pb-4">
                            <div className="space-y-[10px] max-h-[76px] overflow-y-auto pr-0 scrollbar-none [&::-webkit-scrollbar]:hidden">
                                {outcomesToShow.map((outcome) => (
                                    <div key={outcome.id} className="flex items-center justify-between gap-3">
                                        <div className="flex items-center justify-between flex-1 min-w-0">
                                            <span className="text-[13.5px] text-[#B0B3B8] truncate pr-2 font-medium">
                                                {outcome.name}
                                            </span>
                                            <span className={`text-[13.5px] font-bold min-w-[34px] text-right ${Math.round((outcome.price || 0) * 100) === 0 && (outcome.price || 0) > 0 ? 'text-[#8d949e]' : 'text-[#e1e4e8]'}`}>
                                                {Math.round((outcome.price || 0) * 100) === 0 && (outcome.price || 0) > 0 ? '<1%' : `${Math.round((outcome.price || 0) * 100)}%`}
                                            </span>
                                        </div>
                                        <div className="flex gap-[5px] flex-shrink-0">
                                            <button
                                                className="py-[4px] text-[12.5px] font-bold rounded-[4px] bg-[#2D4F46]/40 text-[#00C098] hover:bg-[#2D4F46]/60 transition-colors w-[42px] flex items-center justify-center border border-[#00C098]/10"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    // Handle Yes click
                                                }}
                                            >
                                                Yes
                                            </button>
                                            <button
                                                className="py-[4px] text-[12.5px] font-bold rounded-[4px] bg-[#522929]/40 text-[#E85D5D] hover:bg-[#522929]/60 transition-colors w-[42px] flex items-center justify-center border border-[#E85D5D]/10"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    // Handle No click
                                                }}
                                            >
                                                No
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Footer Stats */}
                    <div className="px-4 py-3 flex items-center justify-between border-t border-border/10 bg-transparent">
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-medium">
                            {market.volume > 0 && (
                                <span className="flex items-center gap-1">
                                    ${formatNumber(market.volume)} Vol.
                                </span>
                            )}
                            <RefreshCw className="w-3 h-3 cursor-pointer hover:text-foreground transition-colors" />
                        </div>

                        <div className="flex items-center gap-2 text-muted-foreground">
                            <Gift className="w-3.5 h-3.5 cursor-pointer hover:text-foreground transition-colors" />
                            <Bookmark className="w-3.5 h-3.5 cursor-pointer hover:text-foreground transition-colors" />
                        </div>
                    </div>

                </div>
            </Link>
        </motion.div>
    );
}
