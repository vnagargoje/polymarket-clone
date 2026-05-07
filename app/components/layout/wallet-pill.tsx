'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useBalance } from 'wagmi';
import { Button } from '~/components/ui/button';
import { Activity } from 'lucide-react';
import { useState, useEffect } from 'react';
import { polygon } from 'wagmi/chains';
import { DepositModal } from '~/components/Modals/DepositModal';
import { useTradingWallet } from '~/hooks/use-trading-wallet';
import { useStore } from '~/stores/useStore';

// pUSD on Polygon — Polymarket V2 collateral. V2 abandoned USDC.e; balance/
// approval checks on the CLOB now read this token. See repo memory Phase 6.
const POLYGON_PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as const;

export function WalletPill() {
    const [mounted, setMounted] = useState(false);
    const [isDepositOpen, setIsDepositOpen] = useState(false);
    const { walletAddress } = useTradingWallet();
    const { setTradingState } = useStore();

    const { data: pusd } = useBalance({
        address: walletAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
    });

    // Surge Balance = total Polymarket portfolio value (positions at current price)
    // for the effective funder wallet, via data-api /value.
    const [surgeBalance, setSurgeBalance] = useState<number | null>(null);
    useEffect(() => {
        if (!walletAddress) { setSurgeBalance(null); return; }
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch(`/api/data/value?user=${walletAddress}`);
                if (!res.ok) return;
                const data = await res.json();
                const v = Array.isArray(data) && data[0]?.value != null ? Number(data[0].value) : 0;
                if (!cancelled) setSurgeBalance(Number.isFinite(v) ? v : 0);
            } catch {
                if (!cancelled) setSurgeBalance(null);
            }
        };
        load();
        const id = setInterval(load, 30_000);
        return () => { cancelled = true; clearInterval(id); };
    }, [walletAddress]);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        const onOpenDeposit = () => setIsDepositOpen(true);
        window.addEventListener('open-deposit-modal', onOpenDeposit);
        return () => window.removeEventListener('open-deposit-modal', onOpenDeposit);
    }, []);

    useEffect(() => {
        const balance = Number(pusd?.formatted || '0');
        setTradingState('balance', Number.isFinite(balance) ? balance : 0);
    }, [setTradingState, pusd?.formatted]);

    if (!mounted) return <div className="h-10 w-48 bg-muted/20 animate-pulse rounded-full" />;

    const tradeableBalance = parseFloat(pusd?.formatted || '0');
    const formattedBalance = tradeableBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const formattedSurge = (surgeBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
                                <img src="/usdt.png" className="w-6 h-6 object-contain brightness-110" alt="pUSD" />
                            </div>
                        </div>

                        {/* Tradeable pUSD balance on the effective Polymarket funder wallet (V2 collateral) */}
                        <div className="flex flex-col justify-center">
                            <span className="text-[9px] text-[#C084FC] font-black tracking-[0.15em] uppercase leading-none mb-1">pUSD</span>
                            <span className="text-[18px] font-bold text-white tracking-tight leading-none">
                                ${formattedBalance}
                            </span>
                        </div>

                        {/* Live mark-to-market portfolio value for the trading wallet. */}
                        <div className="flex flex-col justify-center pl-4 border-l border-white/[0.06]">
                            <span className="text-[9px] text-surge-purple font-black tracking-[0.15em] uppercase leading-none mb-1">Portfolio Value</span>
                            <span className="text-[18px] font-bold text-white tracking-tight leading-none">
                                ${formattedSurge}
                            </span>
                        </div>

                        {/* Deposit Button — opens our DepositModal (wallet balances, pUSD transfer, USDC.e -> pUSD conversion) */}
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
