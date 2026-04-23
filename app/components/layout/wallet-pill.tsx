'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount, useBalance } from 'wagmi';
import { Button } from '~/components/ui/button';
import { Activity } from 'lucide-react';
import { useState, useEffect } from 'react';
import { polygon } from 'wagmi/chains';
import { DepositModal } from '~/components/Modals/DepositModal';

// USDC on Polygon — we read both native + bridged to mirror what the user sees in MetaMask
const POLYGON_USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;
const POLYGON_USDC_NATIVE = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' as const;

export function WalletPill() {
    const [mounted, setMounted] = useState(false);
    const [isDepositOpen, setIsDepositOpen] = useState(false);
    const { address } = useAccount();

    const { data: usdcE } = useBalance({
        address,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
    });
    const { data: usdcNative } = useBalance({
        address,
        token: POLYGON_USDC_NATIVE,
        chainId: polygon.id,
    });

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return <div className="h-10 w-48 bg-muted/20 animate-pulse rounded-full" />;

    const totalUsdc = (parseFloat(usdcE?.formatted || '0') + parseFloat(usdcNative?.formatted || '0'));
    const formattedBalance = totalUsdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    return (
        <>
        <ConnectButton.Custom>
            {({
                account,
                chain,
                openConnectModal,
                openChainModal,
                mounted: rainbowMounted,
            }: any) => {
                const ready = rainbowMounted;
                const connected = ready && account && chain;

                if (!connected) {
                    return (
                        <Button
                            onClick={openConnectModal}
                            className="bg-surge-purple hover:bg-surge-purple/90 text-white rounded-full h-10 px-6 font-bold transition-all shadow-lg shadow-surge-purple/20"
                        >
                            Connect
                        </Button>
                    );
                }

                return (
                    <div className="flex items-center gap-4 bg-[#0d0e12] border border-white/5 rounded-2xl p-1 pr-2 shadow-2xl transition-all">
                        {/* Chain + Token icons */}
                        <div className="flex items-center gap-2 bg-[#1a1c22] rounded-xl p-1 pr-2 border border-white/5 shadow-inner">
                            <div className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center border border-white/10 shadow-md ml-0.5" style={{ background: chain.iconBackground || '#1a1c22' }}>
                                {chain.iconUrl ? (
                                    <img src={chain.iconUrl} alt={chain.name} className="w-4.5 h-4.5 object-contain" />
                                ) : (
                                    <Activity className="w-3.5 h-3.5 text-surge-purple" />
                                )}
                            </div>
                            <div className="w-10 h-7 rounded bg-[#162a2a] border border-[#234444] flex items-center justify-center overflow-hidden shadow-inner">
                                <img src="/usdt.png" className="w-6 h-6 object-contain brightness-110" alt="USDC" />
                            </div>
                        </div>

                        {/* USDC Balance */}
                        <div className="flex flex-col justify-center">
                            <span className="text-[9px] text-[#424b5a] font-black tracking-[0.15em] uppercase leading-none mb-1">Balance</span>
                            <span className="text-[18px] font-bold text-white tracking-tight leading-none">
                                ${formattedBalance}
                            </span>
                        </div>

                        {/* Deposit Button — opens our DepositModal (address, QR-less copy, USDC.e + MATIC balances) */}
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (chain?.unsupported && openChainModal) {
                                    openChainModal();
                                    return;
                                }
                                setIsDepositOpen(true);
                            }}
                            className="bg-[#6d28d9] hover:bg-[#5b21b6] text-white rounded-xl h-[44px] px-6 font-bold text-[15px] transition-all shadow-lg shadow-purple-900/20 active:scale-[0.98]"
                        >
                            Deposit
                        </button>
                    </div>
                );
            }}
        </ConnectButton.Custom>
        <DepositModal isOpen={isDepositOpen} onClose={() => setIsDepositOpen(false)} />
        </>
    );
}
