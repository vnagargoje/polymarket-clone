import React, { useMemo, useState } from 'react';
import { useAccount, useBalance, useWriteContract, usePublicClient } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { maxUint256, parseUnits, type Address } from 'viem';
import {
    Copy,
    Check,
    AlertTriangle,
    ExternalLink,
    ArrowDownToLine,
    ArrowUpFromLine,
    Loader2,
    Repeat,
} from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '../ui/dialog';
import { useTradingWallet } from '~/hooks/use-trading-wallet';
import { useEnableTrading } from '~/hooks/useEnableTrading';
import { toast } from '~/hooks/use-toast';
import { useStore } from '~/stores/useStore';

// USDC.e (bridged) on Polygon — what the CLOB actually uses
const POLYGON_USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;
// Native USDC on Polygon (Circle) — NOT accepted by the CLOB, must be swapped first
const POLYGON_USDC_NATIVE = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' as const;
// pUSD ("Polymarket USD") — the V2 collateral. See repo memory / signing.ts.
const POLYGON_PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as const;

// Polymarket CollateralOnramp — wraps USDC.e → pUSD 1:1 onchain.
// https://docs.polymarket.com/concepts/pusd
const POLYMARKET_COLLATERAL_ONRAMP = '0x93070a847efEf7F70739046A929D47a521F5B8ee' as const;
const POLYMARKET_PORTFOLIO_URL = 'https://polymarket.com/portfolio' as const;

const ERC20_TRANSFER_ABI = [
    {
        name: 'transfer',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'to', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        name: 'allowance',
        type: 'function',
        stateMutability: 'view',
        inputs: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
        ],
        outputs: [{ name: '', type: 'uint256' }],
    },
    {
        name: 'approve',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'spender', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bool' }],
    },
] as const;

// CollateralOnramp.wrap(asset, to, amount) — backed 1:1 by USDC, no slippage.
const COLLATERAL_ONRAMP_ABI = [
    {
        name: 'wrap',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: '_asset', type: 'address' },
            { name: '_to', type: 'address' },
            { name: '_amount', type: 'uint256' },
        ],
        outputs: [],
    },
] as const;

interface DepositModalProps {
    isOpen: boolean;
    onClose: () => void;
}

function fmtUsd(value: string | undefined) {
    if (!value) return '0.00';
    return parseFloat(value).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

function fmtMatic(value: string | undefined) {
    if (!value) return '0.0000';
    return parseFloat(value).toLocaleString('en-US', {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
    });
}

function shortAddr(addr: string | undefined) {
    if (!addr) return '';
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

// ─── Reusable balance card ──────────────────────────────────────────────────

interface WalletCardProps {
    label: string;
    address: Address;
    isOpen: boolean;
    accent?: 'safe' | 'eoa';
    onCopy: (addr: string, key: string) => void;
    copiedKey: string | null;
    cardKey: string;
}

function WalletCard({ label, address, isOpen, accent = 'eoa', onCopy, copiedKey, cardKey }: WalletCardProps) {
    const { data: usdc } = useBalance({
        address,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 6000 : false },
    });
    const { data: pusd } = useBalance({
        address,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 6000 : false },
    });
    const { data: native } = useBalance({
        address,
        token: POLYGON_USDC_NATIVE,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 6000 : false },
    });
    const { data: matic } = useBalance({
        address,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 6000 : false },
    });

    const accentBorder = accent === 'safe' ? 'border-[#0094FF]/30' : 'border-white/5';
    const accentLabel = accent === 'safe' ? 'text-[#0094FF]' : 'text-[#424b5a]';
    const isCopied = copiedKey === cardKey;

    return (
        <div className={`bg-[#0d0e12] border ${accentBorder} rounded-2xl p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
                <div className={`text-[11px] font-black tracking-[0.15em] uppercase ${accentLabel}`}>
                    {label}
                </div>
                <button
                    onClick={() => onCopy(address, cardKey)}
                >
                    {isCopied ? (
                        <>
                            <Check className="w-3 h-3" /> Copied
                        </>
                    ) : (
                        <>
                            <Copy className="w-3 h-3" /> {shortAddr(address)}
                        </>
                    )}
                </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
                <div className="bg-[#16171c] rounded-xl p-2.5">
                    <div className="text-[9px] font-black tracking-[0.1em] uppercase text-[#C084FC] mb-1">
                        pUSD
                    </div>
                    <div className="text-[14px] font-bold text-white leading-none">
                        ${fmtUsd(pusd?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5">
                    <div className="text-[9px] font-black tracking-[0.1em] uppercase text-[#22C55E] mb-1">
                        USDC.e
                    </div>
                    <div className="text-[14px] font-bold text-white leading-none">
                        ${fmtUsd(usdc?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5">
                    <div className="text-[9px] font-black tracking-[0.1em] uppercase text-[#424b5a] mb-1">
                        USDC
                    </div>
                    <div className="text-[14px] font-bold text-white leading-none">
                        ${fmtUsd(native?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5">
                    <div className="text-[9px] font-black tracking-[0.1em] uppercase text-[#424b5a] mb-1">
                        MATIC
                    </div>
                    <div className="text-[14px] font-bold text-white leading-none">
                        {fmtMatic(matic?.formatted)}
                    </div>
                </div>
            </div>
        </div>
    );
}

// ─── USDC.e → pUSD wrap (Polymarket CollateralOnramp) ───────────────────────
//
// Polymarket V2 abandoned USDC.e and uses pUSD as the only collateral. The
// official conversion path is the permissionless `CollateralOnramp.wrap()`
// which mints pUSD 1:1 against USDC.e — no DEX, no liquidity dependency, no
// slippage. We approve the onramp to spend USDC.e from the EOA, then wrap
// directly into the Safe so pUSD lands ready to trade.
// Docs: https://docs.polymarket.com/concepts/pusd

interface WrapToPusdSectionProps {
    eoaAddress: Address;
    recipientAddress: Address;
    recipientLabel: string;
    title: string;
    isOpen: boolean;
    onSuccess: () => void;
}

function WrapToPusdSection({
    eoaAddress,
    recipientAddress,
    recipientLabel,
    title,
    isOpen,
    onSuccess,
}: WrapToPusdSectionProps) {
    const publicClient = usePublicClient({ chainId: polygon.id });
    const { writeContractAsync } = useWriteContract();

    const { data: usdce, refetch: refetchUsdce } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 8000 : false },
    });
    const { data: usdc, refetch: refetchUsdc } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_NATIVE,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 8000 : false },
    });
    const { data: pusd, refetch: refetchPusd } = useBalance({
        address: recipientAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 8000 : false },
    });

    const [amount, setAmount] = useState<string>('');
    const [submitting, setSubmitting] = useState(false);
    const [statusLabel, setStatusLabel] = useState<string | null>(null);

    const usdceValue = parseFloat(usdce?.formatted || '0');
    const sourceTokenLabel = 'USDC.e';
    const sourceTokenAddress = POLYGON_USDC_E;
    const sourceTokenBalance = usdceValue;
    const sourceTokenFormatted = usdce?.formatted;

    const parsed = useMemo(() => {
        const n = parseFloat(amount);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [amount]);

    const setMax = () => {
        if (sourceTokenFormatted) setAmount(parseFloat(sourceTokenFormatted).toFixed(2));
    };

    const canWrap =
        !!publicClient &&
        !submitting &&
        parsed > 0 &&
        parsed <= sourceTokenBalance;

    const handleWrap = async () => {
        if (!canWrap || !publicClient) return;
        setSubmitting(true);
        setStatusLabel(null);
        try {
            const amountIn = parseUnits(parsed.toFixed(6), 6);

            // 1. Ensure the CollateralOnramp has enough allowance from the EOA.
            const currentAllowance = (await publicClient.readContract({
                address: sourceTokenAddress,
                abi: ERC20_TRANSFER_ABI,
                functionName: 'allowance',
                args: [eoaAddress, POLYMARKET_COLLATERAL_ONRAMP],
            })) as bigint;

            if (currentAllowance < amountIn) {
                setStatusLabel(`Approving ${sourceTokenLabel}…`);
                const approveHash = await writeContractAsync({
                    address: sourceTokenAddress,
                    abi: ERC20_TRANSFER_ABI,
                    functionName: 'approve',
                    args: [POLYMARKET_COLLATERAL_ONRAMP, maxUint256],
                });
                toast({
                    title: 'Approval submitted',
                    description: 'Waiting for confirmation…',
                });
                await publicClient.waitForTransactionReceipt({ hash: approveHash });
            }

            // 2. Wrap source token -> pUSD with the selected recipient (`_to`).
            setStatusLabel('Converting…');
            const wrapHash = await writeContractAsync({
                address: POLYMARKET_COLLATERAL_ONRAMP,
                abi: COLLATERAL_ONRAMP_ABI,
                functionName: 'wrap',
                args: [sourceTokenAddress, recipientAddress, amountIn],
            });
            toast({
                title: 'Conversion submitted',
                description: 'Waiting for Polygon to confirm…',
            });
            await publicClient.waitForTransactionReceipt({ hash: wrapHash });

            toast({
                title: 'Conversion complete',
                description: `$${parsed.toFixed(2)} pUSD delivered to your ${recipientLabel}.`,
            });
            setAmount('');
            await Promise.all([refetchUsdce(), refetchUsdc(), refetchPusd()]);
            onSuccess();
        } catch (err: any) {
            const rawMsg = err?.shortMessage || err?.message || 'Conversion failed';
            const msg =
                String(rawMsg).includes('0x49b') || String(rawMsg).toLowerCase().includes('wrap reverted')
                    ? 'Conversion failed on-chain. This route only supports USDC.e -> pUSD. If your funds are native USDC, convert to USDC.e first, then retry.'
                    : rawMsg;
            toast({
                title: 'Conversion failed',
                description: /user rejected|denied/i.test(msg) ? 'You cancelled the transaction.' : msg,
                variant: 'destructive',
            });
        } finally {
            setSubmitting(false);
            setStatusLabel(null);
        }
    };

    return (
        <div className="bg-[#9333EA]/8 border border-[#9333EA]/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#9333EA]/20 flex items-center justify-center shrink-0">
                    <Repeat className="w-3.5 h-3.5 text-[#C084FC]" />
                </div>
                <div className="text-[13px] font-bold text-white">
                    {title}
                </div>
                <div className="ml-auto text-[10px] font-black uppercase tracking-wider text-[#C084FC] bg-[#9333EA]/15 border border-[#9333EA]/30 rounded px-1.5 py-0.5">
                    1:1 Onramp
                </div>
            </div>
            <p className="text-[12px] text-gray-400 leading-relaxed">
                Polymarket V2 settles in <span className="font-bold text-white">pUSD</span>, backed
                1:1 by USDC. This uses Polymarket's official <span className="font-bold text-white">CollateralOnramp</span>{' '}
                from your connected wallet — no slippage, no DEX. Output goes to your {recipientLabel}.
                You'll pay gas in MATIC.
            </p>
            <div className="flex items-center gap-2">
                <button
                    disabled={submitting}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-colors bg-[#16A34A]/20 border-[#16A34A]/40 text-[#86EFAC]"
                >
                    USDC.e
                </button>
                <button
                    disabled
                    className="h-7 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-colors bg-white/5 border-white/10 text-gray-500 cursor-not-allowed"
                >
                    USDC (unsupported here)
                </button>
            </div>
            <div className="flex items-stretch gap-2">
                <div className="flex-1 flex items-center gap-2 bg-[#0d0e12] border border-white/5 rounded-xl px-3">
                    <span className="text-[14px] font-bold text-gray-500">$</span>
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="flex-1 bg-transparent outline-none text-[14px] font-bold text-white py-2.5 placeholder:text-gray-600"
                        disabled={submitting}
                    />
                    <button
                        onClick={setMax}
                        disabled={sourceTokenBalance <= 0.01 || submitting}
                        className="text-[11px] font-black uppercase tracking-wider text-[#C084FC] hover:text-[#D8B4FE] disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        Max
                    </button>
                </div>
                <button
                    onClick={handleWrap}
                    disabled={!canWrap}
                    className="px-4 rounded-xl bg-[#9333EA] hover:bg-[#7E22CE] disabled:bg-[#9333EA]/40 disabled:cursor-not-allowed text-white text-[13px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 min-w-[110px] justify-center"
                >
                    {submitting ? (
                        <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            {statusLabel ?? 'Working…'}
                        </>
                    ) : (
                        'Convert'
                    )}
                </button>
            </div>

            <div className="text-[11px] text-gray-500 min-h-[16px]">
                {parsed > 0 && parsed <= sourceTokenBalance && (
                    <span>
                        You'll receive{' '}
                        <span className="text-white font-bold">{parsed.toFixed(2)} pUSD</span>
                        <span className="text-gray-600"> • 1:1 backed by USDC, no slippage</span>
                    </span>
                )}
                {parsed <= 0 && (
                    <span>
                        Available: ${fmtUsd(sourceTokenFormatted)} {sourceTokenLabel} •
                        {recipientLabel.charAt(0).toUpperCase() + recipientLabel.slice(1)} pUSD: ${fmtUsd(pusd?.formatted)}
                    </span>
                )}
                {parsed > sourceTokenBalance && (
                    <span className="text-amber-300/90">
                        Amount exceeds {sourceTokenLabel} balance (${fmtUsd(sourceTokenFormatted)}).
                    </span>
                )}
            </div>
        </div>
    );
}

// ─── Modal ──────────────────────────────────────────────────────────────────

export function DepositModal({ isOpen, onClose }: DepositModalProps) {
    const { address: eoaAddress } = useAccount();
    const { walletAddress: tradingAddress, isProxyWallet } = useTradingWallet();
    const { setTradingState } = useStore();
    const { triggerReResolution } = useEnableTrading();
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Transfer state (connected wallet -> trading wallet)
    const [transferAmount, setTransferAmount] = useState<string>('');
    const [isTransferring, setIsTransferring] = useState(false);
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();

    // Withdraw state (hosted wallet → EOA)
    const [withdrawAmount, setWithdrawAmount] = useState<string>('');
    const [isWithdrawing, setIsWithdrawing] = useState(false);
    const [withdrawToken, setWithdrawToken] = useState<'usdc' | 'pusd'>('pusd');

    // EOA's USDC.e balance — source for optional USDC.e -> pUSD conversion
    const { data: eoaUsdc, refetch: refetchEoaUsdc } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 6000 : false },
    });

    // EOA's pUSD balance — transferable directly into the trading wallet.
    const { data: eoaPusd, refetch: refetchEoaPusd } = useBalance({
        address: eoaAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 6000 : false },
    });

    // EOA's native MATIC balance — required to pay gas for the pUSD transfer tx.
    const { data: eoaMatic } = useBalance({
        address: eoaAddress,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 10000 : false },
    });
    const eoaMaticValue = parseFloat(eoaMatic?.formatted || '0');
    const hasEnoughMatic = eoaMaticValue >= 0.0005; // ~$0.001 — covers a simple ERC-20 transfer

    // Safe's USDC.e balance — what's available to withdraw back to the EOA
    const { data: safeUsdc, refetch: refetchSafeUsdc } = useBalance({
        address: tradingAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen && !!tradingAddress && isProxyWallet, refetchInterval: isOpen ? 6000 : false },
    });

    // Safe's pUSD balance — common destination for claim payouts in V2.
    const { data: safePusd, refetch: refetchSafePusd } = useBalance({
        address: tradingAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen && !!tradingAddress && isProxyWallet, refetchInterval: isOpen ? 6000 : false },
    });

    const eoaPusdValue = parseFloat(eoaPusd?.formatted || '0');
    const hasPusdToTransfer = eoaPusdValue > 0.01;
    const showTransferRow =
        isProxyWallet &&
        !!eoaAddress &&
        !!tradingAddress &&
        eoaAddress.toLowerCase() !== tradingAddress.toLowerCase();

    const handleCopy = async (addr: string, key: string) => {
        try {
            await navigator.clipboard.writeText(addr);
            setCopiedKey(key);
            setTimeout(() => setCopiedKey(null), 1600);
        } catch {
            /* clipboard blocked */
        }
    };

    const setMax = () => {
        if (eoaPusd?.formatted) {
            setTransferAmount(parseFloat(eoaPusd.formatted).toFixed(2));
        }
    };

    const parsedAmount = useMemo(() => {
        const n = parseFloat(transferAmount);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [transferAmount]);

    const canTransfer =
        showTransferRow &&
        parsedAmount > 0 &&
        parsedAmount <= eoaPusdValue &&
        hasEnoughMatic &&
        !isTransferring;

    const handleTransfer = async () => {
        if (!canTransfer || !tradingAddress) return;
        setTradingState('onboardingStatus', 'checking');
        setIsTransferring(true);
        try {
            const amountRaw = parseUnits(parsedAmount.toFixed(6), 6);
            const hash = await writeContractAsync({
                address: POLYGON_PUSD,
                abi: ERC20_TRANSFER_ABI,
                functionName: 'transfer',
                args: [tradingAddress, amountRaw],
            });
            toast({
                title: 'Transfer submitted',
                description: 'Waiting for Polygon to confirm…',
            });
            if (publicClient) {
                await publicClient.waitForTransactionReceipt({ hash });
            }
            toast({
                title: 'Deposit complete',
                description: `$${parsedAmount.toFixed(2)} pUSD is now in your trading wallet.`,
            });
            setTradingState('onboardingStatus', 'checking');
            setTradingState('nextRequiredAction', 'check_status');
            setTransferAmount('');
            await Promise.all([refetchEoaPusd(), refetchSafePusd()]);
            // Auto-trigger re-resolution to advance to next step
            await triggerReResolution();
        } catch (err: any) {
            const msg = err?.shortMessage || err?.message || 'Transfer failed';
            toast({
                title: 'Transfer failed',
                description: /user rejected|denied/i.test(msg) ? 'You cancelled the transaction.' : msg,
                variant: 'destructive',
            });
            setTradingState('onboardingStatus', 'error');
            setTradingState('lastError', msg);
        } finally {
            setIsTransferring(false);
        }
    };

    // ─── Withdraw (hosted wallet → EOA) ──────────────────────────────────────

    const safeUsdcValue = parseFloat(safeUsdc?.formatted || '0');
    const safePusdValue = parseFloat(safePusd?.formatted || '0');
    const showWithdrawRow = showTransferRow; // same prerequisites as deposit row

    const withdrawTokenAddress = withdrawToken === 'pusd' ? POLYGON_PUSD : POLYGON_USDC_E;
    const withdrawTokenLabel = withdrawToken === 'pusd' ? 'pUSD' : 'USDC.e';
    const selectedSafeBalance = withdrawToken === 'pusd' ? safePusdValue : safeUsdcValue;
    const selectedSafeFormatted = withdrawToken === 'pusd' ? safePusd?.formatted : safeUsdc?.formatted;

    const setWithdrawMax = () => {
        if (selectedSafeFormatted) {
            setWithdrawAmount(parseFloat(selectedSafeFormatted).toFixed(2));
        }
    };

    const parsedWithdrawAmount = useMemo(() => {
        const n = parseFloat(withdrawAmount);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [withdrawAmount]);

    const canWithdraw =
        showWithdrawRow &&
        parsedWithdrawAmount > 0 &&
        parsedWithdrawAmount <= selectedSafeBalance &&
        !isWithdrawing;

    const handleWithdraw = async () => {
        if (!canWithdraw || !tradingAddress || !eoaAddress) return;
        setIsWithdrawing(true);
        setTradingState('onboardingStatus', 'withdrawing');
        try {
            try {
                await navigator.clipboard.writeText(tradingAddress);
            } catch {
                // Clipboard may be blocked in some browsers.
            }

            if (typeof window !== 'undefined') {
                window.open(POLYMARKET_PORTFOLIO_URL, '_blank', 'noopener,noreferrer');
            }

            toast({
                title: 'Continue withdraw on Polymarket',
                description: `Opened portfolio. Withdraw ${parsedWithdrawAmount.toFixed(2)} ${withdrawTokenLabel} from your trading wallet to ${shortAddr(eoaAddress)}. Trading wallet address copied.`,
            });
            setTradingState('lastError', null);
            setTradingState('nextRequiredAction', 'none');
        } finally {
            setIsWithdrawing(false);
            setTradingState('onboardingStatus', 'ready');
        }
    };

    if (!tradingAddress) return null;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[480px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[24px] p-0 overflow-hidden shadow-2xl">
                <DialogHeader className="px-8 pt-8 pb-2">
                    <DialogTitle className="text-[22px] font-bold text-white">
                        Deposit
                    </DialogTitle>
                    <DialogDescription className="text-[14px] text-gray-400 mt-2 font-medium leading-relaxed">
                        Fund your gasless trading wallet (Safe) to start placing orders. Orders settle from your trading wallet, not your connected wallet.
                    </DialogDescription>
                </DialogHeader>

                <div className="px-8 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
                    {/* Trading Safe (proxy) */}
                    {isProxyWallet && (
                        <WalletCard
                            label="Trading Wallet (Safe)"
                            address={tradingAddress}
                            isOpen={isOpen}
                            accent="safe"
                            onCopy={handleCopy}
                            copiedKey={copiedKey}
                            cardKey="safe"
                        />
                    )}

                    {/* Connected EOA */}
                    {eoaAddress && (
                        <WalletCard
                            label="Connected Wallet"
                            address={eoaAddress}
                            isOpen={isOpen}
                            accent="eoa"
                            onCopy={handleCopy}
                            copiedKey={copiedKey}
                            cardKey="eoa"
                        />
                    )}

                    {/* Transfer pUSD to trading wallet row */}
                    {showTransferRow && (
                        <div className="bg-[#0094FF]/8 border border-[#0094FF]/25 rounded-2xl p-4 space-y-3">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg bg-[#0094FF]/20 flex items-center justify-center shrink-0">
                                    <ArrowDownToLine className="w-3.5 h-3.5 text-[#0094FF]" />
                                </div>
                                <div className="text-[13px] font-bold text-white">
                                    Move pUSD to Trading Wallet
                                </div>
                            </div>
                            <p className="text-[12px] text-gray-400 leading-relaxed">
                                Transfer pUSD from your connected wallet to your trading Safe. You'll need a small amount of MATIC in your connected wallet to pay gas.
                            </p>
                            <div className="flex items-stretch gap-2">
                                <div className="flex-1 flex items-center gap-2 bg-[#0d0e12] border border-white/5 rounded-xl px-3">
                                    <span className="text-[14px] font-bold text-gray-500">$</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        inputMode="decimal"
                                        placeholder="0.00"
                                        value={transferAmount}
                                        onChange={(e) => setTransferAmount(e.target.value)}
                                        className="flex-1 bg-transparent outline-none text-[14px] font-bold text-white py-2.5 placeholder:text-gray-600"
                                        disabled={isTransferring}
                                    />
                                    <button
                                        onClick={setMax}
                                        disabled={!hasPusdToTransfer || isTransferring}
                                        className="text-[11px] font-black uppercase tracking-wider text-[#0094FF] hover:text-[#33a8ff] disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                        Max
                                    </button>
                                </div>
                                <button
                                    onClick={handleTransfer}
                                    disabled={!canTransfer}
                                    className="px-4 rounded-xl bg-[#0094FF] hover:bg-[#0080EA] disabled:bg-[#0094FF]/40 disabled:cursor-not-allowed text-white text-[13px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 min-w-[110px] justify-center"
                                >
                                    {isTransferring ? (
                                        <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            Sending…
                                        </>
                                    ) : (
                                        'Deposit'
                                    )}
                                </button>
                            </div>
                            <div className="text-[11px] text-gray-500">
                                Available in connected wallet: ${fmtUsd(eoaPusd?.formatted)} pUSD
                            </div>
                            {!hasEnoughMatic && eoaPusdValue > 0 && (
                                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[12px] leading-relaxed">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    <span>Your connected wallet has no MATIC for gas. Bridge a small amount of MATIC to Polygon to pay the transfer fee (~$0.001).</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Withdraw-from-hosted-wallet row */}
                    {showWithdrawRow && (
                        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 space-y-3">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                                    <ArrowUpFromLine className="w-3.5 h-3.5 text-gray-300" />
                                </div>
                                <div className="text-[13px] font-bold text-white">
                                    Withdraw to Connected Wallet
                                </div>
                                <div className="ml-auto text-[10px] font-black uppercase tracking-wider text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded px-1.5 py-0.5">
                                    External Flow
                                </div>
                            </div>
                            <p className="text-[12px] text-gray-400 leading-relaxed">
                                Move funds from your trading Safe back to your connected wallet. Claim payouts are often in pUSD.
                            </p>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setWithdrawToken('pusd')}
                                    disabled={isWithdrawing}
                                    className={`h-7 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-colors ${
                                        withdrawToken === 'pusd'
                                            ? 'bg-[#9333EA]/20 border-[#9333EA]/40 text-[#D8B4FE]'
                                            : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
                                    }`}
                                >
                                    pUSD
                                </button>
                                <button
                                    onClick={() => setWithdrawToken('usdc')}
                                    disabled={isWithdrawing}
                                    className={`h-7 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-colors ${
                                        withdrawToken === 'usdc'
                                            ? 'bg-[#16A34A]/20 border-[#16A34A]/40 text-[#86EFAC]'
                                            : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
                                    }`}
                                >
                                    USDC.e
                                </button>
                            </div>
                            <div className="flex items-stretch gap-2">
                                <div className="flex-1 flex items-center gap-2 bg-[#0d0e12] border border-white/5 rounded-xl px-3">
                                    <span className="text-[14px] font-bold text-gray-500">$</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        inputMode="decimal"
                                        placeholder="0.00"
                                        value={withdrawAmount}
                                        onChange={(e) => setWithdrawAmount(e.target.value)}
                                        className="flex-1 bg-transparent outline-none text-[14px] font-bold text-white py-2.5 placeholder:text-gray-600"
                                        disabled={isWithdrawing}
                                    />
                                    <button
                                        onClick={setWithdrawMax}
                                        disabled={selectedSafeBalance <= 0.01 || isWithdrawing}
                                        className="text-[11px] font-black uppercase tracking-wider text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                        Max
                                    </button>
                                </div>
                                <button
                                    onClick={handleWithdraw}
                                    disabled={!canWithdraw}
                                    className="px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:bg-white/5 disabled:text-gray-500 disabled:cursor-not-allowed text-white text-[13px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 min-w-[110px] justify-center"
                                >
                                    {isWithdrawing ? (
                                        <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            Opening…
                                        </>
                                    ) : (
                                        'Open Withdraw'
                                    )}
                                </button>
                            </div>
                            <div className="text-[11px] text-gray-500">
                                Available in trading wallet: ${fmtUsd(selectedSafeFormatted)} {withdrawTokenLabel}
                            </div>
                        </div>
                    )}

                    {/* USDC.e → pUSD (V2 collateral) — Polymarket CollateralOnramp 1:1 wrap */}
                    {showTransferRow && eoaAddress && tradingAddress && (
                        <WrapToPusdSection
                            eoaAddress={eoaAddress as Address}
                            recipientAddress={tradingAddress}
                            recipientLabel="trading wallet"
                            title="Convert USDC.e → pUSD (Trading Wallet)"
                            isOpen={isOpen}
                            onSuccess={() => {
                                refetchEoaUsdc();
                                refetchSafeUsdc();
                                refetchSafePusd();
                                refetchEoaPusd();
                                // Advance Enable Trading flow after funds land in proxy.
                                // Delay 2 s so the balance is indexed before we re-resolve.
                                setTimeout(() => triggerReResolution().catch(() => {}), 2000);
                            }}
                        />
                    )}

                    {/* USDC.e → pUSD (Connected wallet) — Polymarket CollateralOnramp 1:1 wrap */}
                    {eoaAddress && (
                        <WrapToPusdSection
                            eoaAddress={eoaAddress as Address}
                            recipientAddress={eoaAddress as Address}
                            recipientLabel="connected wallet"
                            title="Convert USDC.e → pUSD (Connected Wallet)"
                            isOpen={isOpen}
                            onSuccess={() => {
                                refetchEoaUsdc();
                                refetchEoaPusd();
                                refetchSafeUsdc();
                                refetchSafePusd();
                            }}
                        />
                    )}

                    {/* Warning */}
                    <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-[12px] text-amber-200/90 leading-relaxed">
                            Polymarket V2 trades settle in <span className="font-bold">pUSD</span> on Polygon. You can move pUSD directly, or convert USDC.e to pUSD with Polymarket's official collateral onramp above.
                        </div>
                    </div>

                    {/* Helpful links */}
                    <div className="space-y-2 pt-1">
                        <a
                            href={`https://polygonscan.com/address/${tradingAddress}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between text-[13px] text-gray-400 hover:text-white transition-colors"
                        >
                            <span>View Trading Wallet on Polygonscan</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {eoaAddress && (
                            <a
                                href={`https://polygonscan.com/address/${eoaAddress}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between text-[13px] text-gray-400 hover:text-white transition-colors"
                            >
                                <span>View Connected Wallet on Polygonscan</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                        )}
                    </div>
                </div>

                <div className="px-8 pb-8 pt-2 text-[12px] text-gray-500 leading-relaxed">
                    Need MATIC for the one-time transfer gas? Bridge a small amount from any exchange that supports Polygon withdrawals.
                </div>
            </DialogContent>
        </Dialog>
    );
}

