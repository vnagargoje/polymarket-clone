import React, { useState } from 'react';
import { useBalance } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { Copy, Check, AlertTriangle, ExternalLink, ArrowLeftRight } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '../ui/dialog';
import { useTradingWallet } from '~/hooks/use-trading-wallet';

// USDC.e (bridged) on Polygon — what the CLOB actually uses
const POLYGON_USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;
// Native USDC on Polygon (Circle) — NOT accepted by the CLOB, must be swapped first
const POLYGON_USDC_NATIVE = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' as const;

interface DepositModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function DepositModal({ isOpen, onClose }: DepositModalProps) {
    const { walletAddress, isProxyWallet } = useTradingWallet();
    const [copied, setCopied] = useState(false);

    const { data: usdcBalance } = useBalance({
        address: walletAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen && !!walletAddress, refetchInterval: isOpen ? 6000 : false },
    });

    const { data: usdcNativeBalance } = useBalance({
        address: walletAddress,
        token: POLYGON_USDC_NATIVE,
        chainId: polygon.id,
        query: { enabled: isOpen && !!walletAddress, refetchInterval: isOpen ? 6000 : false },
    });

    const { data: maticBalance } = useBalance({
        address: walletAddress,
        chainId: polygon.id,
        query: { enabled: isOpen && !!walletAddress, refetchInterval: isOpen ? 6000 : false },
    });

    const formattedUsdc = usdcBalance
        ? parseFloat(usdcBalance.formatted).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '0.00';
    const formattedUsdcNative = usdcNativeBalance
        ? parseFloat(usdcNativeBalance.formatted).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '0.00';
    const formattedMatic = maticBalance
        ? parseFloat(maticBalance.formatted).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
        : '0.0000';

    const nativeUsdcValue = parseFloat(usdcNativeBalance?.formatted || '0');
    const hasNativeUsdcToSwap = nativeUsdcValue > 0.01;

    const handleCopy = async () => {
        if (!walletAddress) return;
        try {
            await navigator.clipboard.writeText(walletAddress);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch { /* clipboard blocked */ }
    };

    if (!walletAddress) return null;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[460px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[24px] p-0 overflow-hidden shadow-2xl">
                <DialogHeader className="px-8 pt-8 pb-2">
                    <DialogTitle className="text-[22px] font-bold text-white">
                        Deposit
                    </DialogTitle>
                    <DialogDescription className="text-[14px] text-gray-400 mt-2 font-medium leading-relaxed">
                        Send USDC.e on Polygon to your active trading wallet to fund orders.
                    </DialogDescription>
                </DialogHeader>

                <div className="px-8 py-5 space-y-5">
                    {/* Address card */}
                    <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                        <div className="text-[11px] font-black tracking-[0.15em] uppercase text-[#424b5a] mb-2">
                            {isProxyWallet ? 'Proxy trading wallet' : 'Trading wallet'}
                        </div>
                        <div className="flex items-center gap-3">
                            <code className="flex-1 text-[13px] text-white font-mono break-all leading-snug">
                                {walletAddress}
                            </code>
                            <button
                                onClick={handleCopy}
                                className="shrink-0 flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[#0094FF] hover:bg-[#0080EA] text-white text-[13px] font-bold transition-all active:scale-[0.98]"
                            >
                                {copied ? (
                                    <>
                                        <Check className="w-4 h-4" />
                                        Copied
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-4 h-4" />
                                        Copy
                                    </>
                                )}
                            </button>
                        </div>
                    </div>

                    {isProxyWallet && (
                        <div className="rounded-xl border border-[#0094FF]/20 bg-[#0094FF]/10 p-3 text-[12px] leading-relaxed text-[#cde9ff]">
                            This account uses a Polymarket proxy wallet. Orders fund and settle from this address, so its USDC.e balance is the one that will change after fills.
                        </div>
                    )}

                    {/* Balances — three cards: tradeable (USDC.e), swappable (native USDC), gas (MATIC) */}
                    <div className="grid grid-cols-3 gap-3">
                        <div className="bg-[#0d0e12] border border-[#22C55E]/30 rounded-2xl p-4">
                            <div className="text-[10px] font-black tracking-[0.12em] uppercase text-[#22C55E] mb-2">
                                USDC.e · Tradeable
                            </div>
                            <div className="text-[18px] font-bold text-white leading-none">
                                ${formattedUsdc}
                            </div>
                        </div>
                        <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                            <div className="text-[10px] font-black tracking-[0.12em] uppercase text-[#424b5a] mb-2">
                                Native USDC
                            </div>
                            <div className="text-[18px] font-bold text-white leading-none">
                                ${formattedUsdcNative}
                            </div>
                        </div>
                        <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                            <div className="text-[10px] font-black tracking-[0.12em] uppercase text-[#424b5a] mb-2">
                                MATIC · Gas
                            </div>
                            <div className="text-[18px] font-bold text-white leading-none">
                                {formattedMatic}
                            </div>
                        </div>
                    </div>

                    {/* Native-USDC-present CTA: prompt user to swap to USDC.e */}
                    {hasNativeUsdcToSwap && (
                        <a
                            href={`https://quickswap.exchange/#/swap?inputCurrency=${POLYGON_USDC_NATIVE}&outputCurrency=${POLYGON_USDC_E}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0094FF]/10 hover:bg-[#0094FF]/15 border border-[#0094FF]/30 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-[#0094FF]/20 flex items-center justify-center shrink-0">
                                    <ArrowLeftRight className="w-4 h-4 text-[#0094FF]" />
                                </div>
                                <div>
                                    <div className="text-[13px] font-bold text-white leading-tight">
                                        Swap USDC → USDC.e on QuickSwap
                                    </div>
                                    <div className="text-[11px] text-gray-400 mt-0.5 leading-tight">
                                        You have ${formattedUsdcNative} native USDC. Swap to USDC.e to trade.
                                    </div>
                                </div>
                            </div>
                            <ExternalLink className="w-4 h-4 text-[#0094FF] shrink-0" />
                        </a>
                    )}

                    {/* Warning */}
                    <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-[12px] text-amber-200/90 leading-relaxed">
                            Polymarket trades settle in <span className="font-bold">USDC.e</span> (bridged)
                            on Polygon — not native USDC. Only send USDC.e on Polygon to this trading wallet,
                            or deposit native USDC and swap using the button above.
                        </div>
                    </div>

                    {/* Helpful links */}
                    <div className="space-y-2">
                        <a
                            href={`https://polygonscan.com/address/${walletAddress}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between text-[13px] text-gray-400 hover:text-white transition-colors"
                        >
                            <span>View on Polygonscan</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                            href={`https://polygonscan.com/token/${POLYGON_USDC_E}?a=${walletAddress}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between text-[13px] text-gray-400 hover:text-white transition-colors"
                        >
                            <span>USDC.e token contract</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                    </div>
                </div>

                <div className="px-8 pb-8 pt-2 text-[12px] text-gray-500 leading-relaxed">
                    Need MATIC for gas? You can bridge a small amount from any exchange that
                    supports Polygon withdrawals, or use a faucet / swap.
                </div>
            </DialogContent>
        </Dialog>
    );
}
