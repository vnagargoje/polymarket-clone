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
import { motion } from 'framer-motion';
import { Check, Loader2, Wallet, Key, Landmark, ArrowRight, ShieldCheck } from 'lucide-react';

interface EnableTradingModalProps {
    isOpen: boolean;
    onClose: () => void;
}

function toFriendlyError(input: unknown): string {
    const data = input && typeof input === 'object' ? (input as any)?.response?.data : null;
    const detail = data?.detail ? String(data.detail) : '';
    const status = input && typeof input === 'object' ? (input as any)?.response?.status : undefined;
    const msg = input && typeof input === 'object' && 'message' in input
        ? String((input as any).message || '')
        : String(input || '');

    if (status === 502 && (data?.error === 'Relayer proxy failed' || /fetch failed|ENOTFOUND|EAI_AGAIN/i.test(detail))) {
        return 'Polymarket relayer is temporarily unreachable. Your approval state was not changed. Wait a few seconds, click Check Again, then retry Approve Tokens.';
    }

    if (/Relayer proxy failed|fetch failed|ENOTFOUND|EAI_AGAIN/i.test(`${msg} ${detail}`)) {
        return 'Polymarket relayer is temporarily unreachable. Wait a few seconds, click Check Again, then retry this step.';
    }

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
    const { bridgeRegisterWallet, deriveApiKeys, approveTokens, resolveAccountState, isLoading, triggerReResolution } = useEnableTrading();
    const [currentStep, setCurrentStep] = useState(1);
    const [error, setError] = useState<string | null>(null);
    const [provisioningTimeElapsed, setProvisioningTimeElapsed] = useState(0);

    const nextAction = trading.nextRequiredAction;
    const isWaitingForProxy = nextAction === 'wait_proxy' || trading.onboardingStatus === 'waiting_for_proxy';

    useEffect(() => {
        if (!isWaitingForProxy) {
            setProvisioningTimeElapsed(0);
            return;
        }

        const interval = setInterval(() => {
            setProvisioningTimeElapsed((prev) => prev + 1);
        }, 1000);

        return () => clearInterval(interval);
    }, [isWaitingForProxy]);

    useEffect(() => {
        if (!isOpen) return;
        resolveAccountState().catch(() => {});
        setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    useEffect(() => {
        const nextStep =
            nextAction === 'register_wallet' || nextAction === 'wait_proxy' ? 1
            : nextAction === 'deposit_funds' ? 2
            : nextAction === 'enable_api' ? 3
            : nextAction === 'approve_tokens' ? 4
            : 5;
        setCurrentStep(nextStep);
    }, [nextAction]);

    useEffect(() => {
        if (!isOpen) return;
        if (nextAction !== 'check_status') return;
        if (isLoading) return;

        const timer = setTimeout(() => {
            triggerReResolution().catch(() => {
                // Resolver stores error state when needed.
            });
        }, 1500);

        return () => clearTimeout(timer);
    }, [isOpen, nextAction, isLoading, triggerReResolution]);

    const handleStep = async () => {
        setError(null);
        try {
            if (nextAction === 'register_wallet' || nextAction === 'wait_proxy') {
                await bridgeRegisterWallet();
                return;
            }
            if (nextAction === 'deposit_funds') {
                window.dispatchEvent(new CustomEvent('open-deposit-modal'));
                onClose();
                return;
            }
            if (nextAction === 'enable_api') {
                await deriveApiKeys();
                return;
            }
            if (nextAction === 'approve_tokens') {
                await approveTokens();
                return;
            }
            if (nextAction === 'check_status') {
                await triggerReResolution();
                return;
            }
            onClose();
        } catch (err: any) {
            setError(toFriendlyError(err));
        }
    };

    const steps = [
        {
            id: 1,
            title: 'Deploy Trading Wallet',
            description: (() => {
                if (trading.isProxyDeployed && trading.signatureType === 3) {
                    return `Your deposit wallet is deployed and ready. Wallet: ${trading.proxyAddress ? `${trading.proxyAddress.slice(0, 6)}...${trading.proxyAddress.slice(-4)}` : ''}`;
                }
                if (trading.isProxyDeployed && trading.signatureType === 2) {
                    return 'Your Polymarket hosted wallet is registered and ready.';
                }
                if (isWaitingForProxy) {
                    return `Deploying deposit wallet (${provisioningTimeElapsed}s)... No signature required — the relayer deploys it for you.`;
                }
                return 'Deploy your deposit wallet via the Polymarket relayer. No signature or gas required from your wallet.';
            })(),
            icon: Wallet,
            isDone: trading.isProxyDeployed,
        },
        {
            id: 2,
            title: 'Deposit pUSD',
            description: ['needs_api_key', 'needs_approvals', 'ready'].includes(trading.onboardingStatus)
                ? 'Trading wallet has funded collateral balance.'
                : 'Send pUSD to your trading wallet, or convert USDC.e via the deposit screen.',
            icon: Landmark,
            isDone: ['needs_api_key', 'needs_approvals', 'ready'].includes(trading.onboardingStatus),
        },
        {
            id: 3,
            title: 'Enable Trading',
            description: 'Sign a message to generate your CLOB API keys (on-chain credentials for trading).',
            icon: Key,
            isDone: trading.isApiEnabled,
        },
        {
            id: 4,
            title: 'Approve Tokens (pUSD)',
            description: trading.signatureType === 3
                ? 'Grant your deposit wallet permission to spend pUSD and outcome tokens. Sign one batch — no gas.'
                : 'Grant your trading wallet permission to use pUSD and outcome tokens.',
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

                <div className="px-8 pb-10 pt-2 space-y-3">
                    {nextAction === 'deposit_funds' && (
                        <button
                            onClick={async () => { setError(null); await triggerReResolution(); }}
                            disabled={isLoading}
                            className="w-full text-[13px] text-gray-400 hover:text-white transition-colors py-1 disabled:opacity-40"
                        >
                            Already deposited? Re-check balance →
                        </button>
                    )}
                    <Button
                        onClick={handleStep}
                        disabled={isLoading}
                        className={`w-full h-[56px] rounded-[14px] text-[17px] font-bold transition-all duration-300 flex items-center justify-center gap-3 ${currentStep === 5
                            ? 'bg-[#3ceb6c] hover:bg-[#34d160] text-[#1a1b20]'
                            : 'bg-[#0094FF] hover:bg-[#0080EA] text-white shadow-[0_4px_20px_rgba(0,148,255,0.3)]'
                            }`}
                    >
                        {isLoading ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : currentStep === 5 ? (
                            <Check className="w-5 h-5 stroke-[3px]" />
                        ) : null}

                        <span className="relative top-[-1px]">
                            {(nextAction === 'register_wallet' || nextAction === 'wait_proxy') && (isLoading ? 'Registering…' : 'Register Wallet')}
                            {nextAction === 'deposit_funds' && 'Open Deposit'}
                            {nextAction === 'enable_api' && (isLoading ? 'Signing…' : 'Sign')}
                            {nextAction === 'approve_tokens' && (isLoading ? 'Approving…' : 'Approve Tokens')}
                            {nextAction === 'check_status' && (isLoading ? 'Checking…' : 'Check Again')}
                            {(nextAction === 'none' || nextAction === 'connect_wallet') && 'Start Trading'}
                        </span>

                        {!isLoading && currentStep < 5 && (
                            <ArrowRight className="w-5 h-5 opacity-50" />
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
