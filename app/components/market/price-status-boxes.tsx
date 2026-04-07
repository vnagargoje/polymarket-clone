import React from 'react';
import { cn } from '~/utils/utils';

interface StatusBoxProps {
    label: string;
    value: string;
    color?: 'white' | 'gold' | 'green';
}

const StatusBox = ({ label, value, color = 'white' }: StatusBoxProps) => {
    const valueClass = cn(
        "text-3xl font-black transition-all",
        color === 'white' && "text-foreground",
        color === 'gold' && "text-surge-gold",
        color === 'green' && "text-surge-green"
    );

    const glowClass = cn(
        "absolute top-0 right-0 w-32 h-32 blur-3xl -mr-16 -mt-16 opacity-30 transition-all group-hover:opacity-60",
        color === 'white' && "bg-white/5",
        color === 'gold' && "bg-surge-gold/10",
        color === 'green' && "bg-surge-green/10"
    );

    return (
        <div className="bg-[#1b1e28] border border-white/5 rounded-2xl p-5 shadow-xl relative overflow-hidden group hover:border-white/10 transition-all">
            <div className={glowClass}></div>
            <div className="text-[11px] font-black uppercase tracking-[0.2em] text-muted-foreground/60 mb-2 relative z-10">
                {label}
            </div>
            <div className={cn(valueClass, "relative z-10")}>
                {value}
            </div>
        </div>
    );
};

interface PriceStatusBoxesProps {
    targetPrice?: number | null;
    currentPrice?: number | null;
    assetLabel?: string;
    isLoading?: boolean;
}

export function PriceStatusBoxes({ targetPrice, currentPrice, assetLabel, isLoading }: PriceStatusBoxesProps) {
    if (isLoading) {
        return (
            <div className="grid grid-cols-2 gap-4">
                <div className="h-[100px] rounded-2xl bg-white/5 animate-pulse" />
                <div className="h-[100px] rounded-2xl bg-white/5 animate-pulse" />
            </div>
        );
    }

    if (!targetPrice && !currentPrice) return null;

    const formattedTarget = targetPrice 
        ? `$${targetPrice.toLocaleString()}`
        : '---';

    const formattedCurrent = currentPrice
        ? `$${currentPrice.toLocaleString()}`
        : '---';

    return (
        <div className="grid grid-cols-2 gap-4">
            <StatusBox 
                label="Price to beat" 
                value={formattedTarget} 
                color="white" 
            />
            <StatusBox 
                label={`Current ${assetLabel || 'Price'}`} 
                value={formattedCurrent} 
                color="gold" 
            />
        </div>
    );
}
