import React, { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { useStore } from '../../stores/useStore';
import { useEnableTrading } from '../../hooks/useEnableTrading';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Loader2, Wallet, Key, Landmark, ArrowRight, ShieldCheck } from 'lucide-react';

interface EnableTradingModalProps {
    isOpen: boolean;
    onClose: () => void;
}

function toFriendlyError(input: unknown): string {
    const msg = input && typeof input === 'object' && 'message' in input
        ? String((input as any).message || '')
        : String(input || '');

    if (/^0x[0-9a-fA-F]{8,}$/.test(msg.trim())) {
        return 'Transaction reverted on-chain. This often means the Safe was already deployed or the request is stale. Click Check Again, then continue.';
    }

    if (msg.includes('Rate limit exceeded')) {
        return 'Too many setup attempts in a short time. Please wait a minute and try again.';
    }

    return msg || 'Action failed. Please check your wallet and try again.';
}

export function EnableTradingModal({ isOpen, onClose }: EnableTradingModalProps) {
    const { trading } = useStore();
    const { deployProxy, deriveApiKeys, approveTokens, isLoading } = useEnableTrading();
    const [currentStep, setCurrentStep] = useState(1);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;

        // Always derive the active step from the latest store flags so the
        // modal can move backwards when a stale approval flag gets cleared.
        const nextStep = !trading.isProxyDeployed
            ? 1
            : !trading.isApiEnabled
                ? 2
                : !trading.isTokensApproved
                    ? 3
                    : 4;

        setCurrentStep(nextStep);
        setError(null);
    }, [
        isOpen,
        trading.isProxyDeployed,
        trading.isApiEnabled,
        trading.isTokensApproved,
    ]);

    const handleStep = async () => {
        setError(null);
        try {
            if (currentStep === 1) await deployProxy();
            if (currentStep === 2) await deriveApiKeys();
            if (currentStep === 3) await approveTokens();
            if (currentStep === 4) onClose();
        } catch (err: any) {
            setError(toFriendlyError(err));
        }
    };

    const steps = [
        {
            id: 1,
            title: 'Set Up Trading Wallet',
            description: trading.isProxyDeployed
                ? 'Gasless trading wallet ready. This Safe acts as the funder for all your orders.'
                : 'We deploy a Polymarket-compatible Safe wallet for you and cover the deployment gas.',
            icon: Wallet,
            isDone: trading.isProxyDeployed,
        },
        {
            id: 2,
            title: 'Enable Trading',
            description: 'Sign a message to fetch or generate your CLOB API keys.',
            icon: Key,
            isDone: trading.isApiEnabled,
        },
        {
            id: 3,
            title: 'Approve Tokens',
            description: 'Sign 4 Safe approval messages — we submit them on-chain and pay the gas. No MATIC needed.',
            icon: Landmark,
            isDone: trading.isTokensApproved,
        },
    ];

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[440px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[24px] p-0 overflow-hidden shadow-2xl">
                <DialogHeader className="px-8 pt-8 pb-4">
                    <DialogTitle className="flex items-center gap-3 text-[22px] font-bold text-white">
                        <div className="p-2 rounded-xl bg-[#0094FF]/10">
                            <ShieldCheck className="w-6 h-6 text-[#0094FF]" />
                        </div>
                        Enable Trading
                    </DialogTitle>
                    <DialogDescription className="text-[15px] text-gray-400 mt-2 font-medium leading-relaxed">
                        Follow these steps to set up your account for trading on the Polymarket CLOB.
                    </DialogDescription>
                </DialogHeader>

                <div className="px-8 py-6 space-y-8 relative">
                    {/* Progress Track */}
                    <div className="absolute left-[54px] top-[50px] bottom-[70px] w-[2px] bg-[#2D2D2D]" />

                    {steps.map((step, index) => {
                        const Icon = step.icon;
                        const isActive = currentStep === step.id;
                        const isDone = step.isDone;

                        return (
                            <motion.div
                                key={step.id}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: index * 0.1 }}
                                className={`flex items-start gap-6 relative z-10 ${isActive ? 'opacity-100' : isDone ? 'opacity-100' : 'opacity-40'
                                    }`}
                            >
                                <div
                                    className={`w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0 transition-all duration-300 border-2 ${isDone
                                        ? 'bg-[#0094FF]/10 border-[#0094FF] text-[#0094FF]'
                                        : isActive
                                            ? 'bg-[#0094FF] border-[#0094FF] text-white shadow-[0_0_20px_rgba(0,148,255,0.4)]'
                                            : 'bg-[#1a1b20] border-[#2D2D2D] text-gray-500'
                                        }`}
                                >
                                    {isDone ? (
                                        <Check className="w-6 h-6 stroke-[3px]" />
                                    ) : (
                                        <Icon className="w-5 h-5" />
                                    )}
                                </div>

                                <div className="flex-1 pt-1.5">
                                    <div className="flex items-center justify-between">
                                        <h3 className={`font-bold text-[17px] ${isActive || isDone ? 'text-white' : 'text-gray-500'}`}>
                                            {step.title}
                                        </h3>
                                        {isDone && (
                                            <span className="text-[12px] font-bold text-[#0094FF] uppercase tracking-wider">Done</span>
                                        )}
                                    </div>
                                    <p className="text-[14px] text-gray-400 mt-1 font-medium leading-relaxed">
                                        {step.description}
                                    </p>
                                </div>
                            </motion.div>
                        );
                    })}
                </div>

                {error && (
                    <div className="px-8 mt-4">
                        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-[13px] font-medium text-center">
                            {error}
                        </div>
                    </div>
                )}

                <div className="px-8 pb-10 pt-2">
                    <Button
                        onClick={handleStep}
                        disabled={isLoading}
                        className={`w-full h-[56px] rounded-[14px] text-[17px] font-bold transition-all duration-300 flex items-center justify-center gap-3 ${currentStep === 4
                            ? 'bg-[#3ceb6c] hover:bg-[#34d160] text-[#1a1b20]'
                            : 'bg-[#0094FF] hover:bg-[#0080EA] text-white shadow-[0_4px_20px_rgba(0,148,255,0.3)]'
                            }`}
                    >
                        {isLoading ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : currentStep === 4 ? (
                            <Check className="w-5 h-5 stroke-[3px]" />
                        ) : null}

                        <span className="relative top-[-1px]">
                            {currentStep === 1 && (isLoading ? 'Setting Up…' : trading.isProxyDeployed ? 'Continue' : 'Set Up Wallet')}
                            {currentStep === 2 && (isLoading ? 'Signing…' : 'Sign')}
                            {currentStep === 3 && (isLoading ? 'Approving…' : 'Approve Tokens')}
                            {currentStep === 4 && 'Start Trading'}
                        </span>

                        {!isLoading && currentStep < 4 && (
                            <ArrowRight className="w-5 h-5 opacity-50" />
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
