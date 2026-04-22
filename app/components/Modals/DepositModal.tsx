import React, { useState } from 'react';
import { useAccount, useBalance } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { Copy, Check, AlertTriangle, ExternalLink } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '../ui/dialog';

// USDC.e on Polygon — must match useEnableTrading + signing.ts
const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;

interface DepositModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function DepositModal({ isOpen, onClose }: DepositModalProps) {
    const { address } = useAccount();
    const [copied, setCopied] = useState(false);

    const { data: usdcBalance } = useBalance({
        address,
        token: POLYGON_USDC,
        chainId: polygon.id,
        query: { enabled: isOpen && !!address, refetchInterval: isOpen ? 6000 : false },
    });

    const { data: maticBalance } = useBalance({
        address,
        chainId: polygon.id,
        query: { enabled: isOpen && !!address, refetchInterval: isOpen ? 6000 : false },
    });

    const formattedUsdc = usdcBalance
        ? parseFloat(usdcBalance.formatted).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '0.00';
    const formattedMatic = maticBalance
        ? parseFloat(maticBalance.formatted).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
        : '0.0000';

    const handleCopy = async () => {
        if (!address) return;
        try {
            await navigator.clipboard.writeText(address);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch { /* clipboard blocked */ }
    };

    if (!address) return null;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[460px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[24px] p-0 overflow-hidden shadow-2xl">
                <DialogHeader className="px-8 pt-8 pb-2">
                    <DialogTitle className="text-[22px] font-bold text-white">
                        Deposit
                    </DialogTitle>
                    <DialogDescription className="text-[14px] text-gray-400 mt-2 font-medium leading-relaxed">
                        Send USDC.e on the Polygon network to your wallet to start trading.
                    </DialogDescription>
                </DialogHeader>

                <div className="px-8 py-5 space-y-5">
                    {/* Address card */}
                    <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                        <div className="text-[11px] font-black tracking-[0.15em] uppercase text-[#424b5a] mb-2">
                            Your wallet address
                        </div>
                        <div className="flex items-center gap-3">
                            <code className="flex-1 text-[13px] text-white font-mono break-all leading-snug">
                                {address}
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

                    {/* Balances */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                            <div className="text-[11px] font-black tracking-[0.15em] uppercase text-[#424b5a] mb-2">
                                USDC.e Balance
                            </div>
                            <div className="text-[20px] font-bold text-white leading-none">
                                ${formattedUsdc}
                            </div>
                        </div>
                        <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-4">
                            <div className="text-[11px] font-black tracking-[0.15em] uppercase text-[#424b5a] mb-2">
                                MATIC (gas)
                            </div>
                            <div className="text-[20px] font-bold text-white leading-none">
                                {formattedMatic}
                            </div>
                        </div>
                    </div>

                    {/* Warning */}
                    <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-[12px] text-amber-200/90 leading-relaxed">
                            Only send <span className="font-bold">USDC.e on Polygon</span> to this
                            address. Sending any other token or using a different network will
                            result in loss of funds.
                        </div>
                    </div>

                    {/* Helpful links */}
                    <div className="space-y-2">
                        <a
                            href={`https://polygonscan.com/address/${address}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between text-[13px] text-gray-400 hover:text-white transition-colors"
                        >
                            <span>View on Polygonscan</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                            href={`https://polygonscan.com/token/${POLYGON_USDC}?a=${address}`}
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
