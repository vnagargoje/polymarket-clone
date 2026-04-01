'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount } from 'wagmi';
import { Button } from '~/components/ui/button';
import { ChevronDown, Activity } from 'lucide-react';
import { useState, useEffect } from 'react';

export function WalletPill() {
    const [mounted, setMounted] = useState(false);
    const { address } = useAccount();

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return <div className="h-10 w-48 bg-muted/20 animate-pulse rounded-full" />;

    return (
        <ConnectButton.Custom>
            {({
                account,
                chain,
                openConnectModal,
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
                        {/* Dynamic Icon Container Pill */}
                        <div className="flex items-center gap-2 bg-[#1a1c22] rounded-xl p-1 pr-2 border border-white/5 shadow-inner">
                            {/* Chain Icon (Circle) */}
                            <div className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center border border-white/10 shadow-md ml-0.5" style={{ background: chain.iconBackground || '#1a1c22' }}>
                                {chain.iconUrl ? (
                                    <img src={chain.iconUrl} alt={chain.name} className="w-4.5 h-4.5 object-contain" />
                                ) : (
                                    <Activity className="w-3.5 h-3.5 text-surge-purple" />
                                )}
                            </div>

                            {/* USDT Icon (Square) */}
                            <div className="w-10 h-7 rounded bg-[#162a2a] border border-[#234444] flex items-center justify-center overflow-hidden shadow-inner">
                                <img
                                    src="/usdt.png"
                                    className="w-6 h-6 object-contain brightness-110"
                                    alt="USDT"
                                />
                            </div>
                        </div>

                        {/* Balance Section */}
                        <div className="flex flex-col justify-center">
                            <span className="text-[9px] text-[#424b5a] font-black tracking-[0.15em] uppercase leading-none mb-1">Balance</span>
                            <span className="text-[18px] font-bold text-white tracking-tight leading-none">
                                ${account.displayBalance?.split(' ')[0] || '42,912.80'}
                            </span>
                        </div>

                        {/* Profit Badge */}
                        <div className="flex items-center gap-1 bg-[#0a1f18] border border-[#12362a] text-[#4ade80] px-3 py-2 rounded-lg h-[44px]">
                            <ChevronDown className="w-3.5 h-3.5 rotate-180 stroke-[3]" />
                            <span className="text-[14px] font-black tracking-tight">12.4%</span>
                        </div>

                        {/* Deposit Button */}
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                // Open deposit modal
                            }}
                            className="bg-[#6d28d9] hover:bg-[#5b21b6] text-white rounded-xl h-[44px] px-6 font-bold text-[15px] transition-all shadow-lg shadow-purple-900/20 active:scale-[0.98]"
                        >
                            Deposit
                        </button>
                    </div>
                );
            }}
        </ConnectButton.Custom>
    );
}
