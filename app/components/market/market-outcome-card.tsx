'use client';

import { motion } from 'framer-motion';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Card } from '~/components/ui/card';
import { cn } from '~/utils/utils';

interface MarketOutcomeCardProps {
    market: any;
    outcome: string; // 'YES' | 'NO' | 'Up' | 'Down'
}

export function MarketOutcomeCard({
    market,
    outcome,
}: MarketOutcomeCardProps) {
    const isResolving = outcome === 'Resolving...';
    const displayOutcome = isResolving ? 'Hold on, determining winner...' : (outcome.charAt(0).toUpperCase() + outcome.slice(1).toLowerCase());

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="w-full"
        >
            <Card className="border-[#2D2D2D]/40 shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[24px] flex flex-col">
                <div className="p-8 flex flex-col items-center text-center space-y-6">
                    {/* Status Icon */}
                    {isResolving ? (
                        <div className="w-12 h-12 flex items-center justify-center">
                            <Loader2 size={32} className="text-[#3b82f6] animate-spin" />
                        </div>
                    ) : (
                        <div className="w-16 h-16 rounded-full flex items-center justify-center shadow-lg bg-[#3b82f6]/20 text-[#3b82f6] shadow-[#3b82f6]/10">
                            <CheckCircle2 size={36} />
                        </div>
                    )}

                    {/* Outcome Text */}
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <h2 className={cn(
                                "font-semibold tracking-tight",
                                isResolving ? "text-[18px] text-[#E1E4E8]" : "text-[24px] text-[#3b82f6]"
                            )}>
                                {isResolving ? displayOutcome : `Outcome: ${displayOutcome}`}
                            </h2>
                            <p className="text-[#71717A] text-[14px] font-medium max-w-[240px] mx-auto leading-relaxed">
                                {market.title}
                            </p>
                        </div>

                        {isResolving && (
                            <p className="text-[#71717A] text-[13px] font-medium max-w-[280px] mx-auto leading-relaxed">
                                This market has ended. Final resolution will appear automatically as soon as it is available on-chain.
                            </p>
                        )}
                    </div>


                    <div className="text-center text-[11px] font-medium text-[#4F5B67] px-2 flex items-center justify-center gap-1">
                        By trading you agree to SURGE's <a href="#" className="text-[#94A3B8] underline hover:text-white transition-colors">Terms of Use</a>
                    </div>
                </div>
            </Card>
        </motion.div>
    );
}
