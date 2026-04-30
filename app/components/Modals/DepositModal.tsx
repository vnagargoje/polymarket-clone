import React, { useMemo, useState } from 'react';
import { useAccount, useBalance, useWriteContract, usePublicClient, useSignTypedData } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { maxUint256, parseUnits, type Address } from 'viem';
import {
    Copy,
    Check,
    AlertTriangle,
    ExternalLink,
    ArrowLeftRight,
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
import { toast } from '~/hooks/use-toast';

// USDC.e (bridged) on Polygon — what the CLOB actually uses
const POLYGON_USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;
// Native USDC on Polygon (Circle) — NOT accepted by the CLOB, must be swapped first
const POLYGON_USDC_NATIVE = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' as const;
// pUSD ("Polymarket USD") — the V2 collateral. See repo memory / signing.ts.
const POLYGON_PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as const;

// Polymarket CollateralOnramp — wraps USDC.e → pUSD 1:1 onchain.
// https://docs.polymarket.com/concepts/pusd
const POLYMARKET_COLLATERAL_ONRAMP = '0x93070a847efEf7F70739046A929D47a521F5B8ee' as const;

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

// ─── Relayer helpers (Safe → EOA gasless withdraw) ──────────────────────────

interface WithdrawSafeTx {
    to: Address;
    value: string;
    data: `0x${string}`;
    operation: number;
    safeTxGas: string;
    baseGas: string;
    gasPrice: string;
    gasToken: Address;
    refundReceiver: Address;
    nonce: string;
}

interface PreparedWithdraw {
    safeTx: WithdrawSafeTx;
    typedData: {
        domain: { chainId: number; verifyingContract: Address };
        types: Record<string, Array<{ name: string; type: string }>>;
        primaryType: 'SafeTx';
        message: WithdrawSafeTx;
    };
}

function makeIdempotencyKey() {
    return `${Date.now()}-withdraw-${Math.random().toString(36).slice(2, 10)}`;
}

async function relayerPrepareWithdraw(params: {
    userAddress: Address;
    safeAddress: Address;
    token: Address;
    recipient: Address;
    amount: string;
    idempotencyKey: string;
}): Promise<PreparedWithdraw> {
    const res = await fetch('/api/relayer/exec-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Relayer prepare failed');
    }
    return { safeTx: data.safeTx, typedData: data.typedData };
}

async function relayerSubmitWithdraw(params: {
    userAddress: Address;
    safeAddress: Address;
    token: Address;
    recipient: Address;
    amount: string;
    safeTx: WithdrawSafeTx;
    signature: `0x${string}`;
    idempotencyKey: string;
}) {
    const res = await fetch('/api/relayer/exec-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Relayer submit failed');
    }
    return data as { txHash: `0x${string}` };
}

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
                    className="flex items-center gap-1.5 px-2 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-bold text-white transition-all active:scale-[0.98]"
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
    safeAddress: Address;
    isOpen: boolean;
    onSuccess: () => void;
}

function WrapToPusdSection({ eoaAddress, safeAddress, isOpen, onSuccess }: WrapToPusdSectionProps) {
    const publicClient = usePublicClient({ chainId: polygon.id });
    const { writeContractAsync } = useWriteContract();

    const { data: usdce, refetch: refetchUsdce } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 8000 : false },
    });
    const { data: pusd, refetch: refetchPusd } = useBalance({
        address: safeAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 8000 : false },
    });

    const [amount, setAmount] = useState<string>('');
    const [submitting, setSubmitting] = useState(false);
    const [statusLabel, setStatusLabel] = useState<string | null>(null);

    const usdceValue = parseFloat(usdce?.formatted || '0');
    const parsed = useMemo(() => {
        const n = parseFloat(amount);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [amount]);

    const setMax = () => {
        if (usdce?.formatted) setAmount(parseFloat(usdce.formatted).toFixed(2));
    };

    const canWrap =
        !!publicClient &&
        !submitting &&
        parsed > 0 &&
        parsed <= usdceValue;

    const handleWrap = async () => {
        if (!canWrap || !publicClient) return;
        setSubmitting(true);
        setStatusLabel(null);
        try {
            const amountIn = parseUnits(parsed.toFixed(6), 6);

            // 1. Ensure the CollateralOnramp has enough USDC.e allowance from the EOA.
            const currentAllowance = (await publicClient.readContract({
                address: POLYGON_USDC_E,
                abi: ERC20_TRANSFER_ABI,
                functionName: 'allowance',
                args: [eoaAddress, POLYMARKET_COLLATERAL_ONRAMP],
            })) as bigint;

            if (currentAllowance < amountIn) {
                setStatusLabel('Approving USDC.e…');
                const approveHash = await writeContractAsync({
                    address: POLYGON_USDC_E,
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

            // 2. Wrap USDC.e → pUSD with the Safe as recipient (`_to`).
            setStatusLabel('Converting…');
            const wrapHash = await writeContractAsync({
                address: POLYMARKET_COLLATERAL_ONRAMP,
                abi: COLLATERAL_ONRAMP_ABI,
                functionName: 'wrap',
                args: [POLYGON_USDC_E, safeAddress, amountIn],
            });
            toast({
                title: 'Conversion submitted',
                description: 'Waiting for Polygon to confirm…',
            });
            await publicClient.waitForTransactionReceipt({ hash: wrapHash });

            toast({
                title: 'Conversion complete',
                description: `$${parsed.toFixed(2)} pUSD delivered to your trading wallet.`,
            });
            setAmount('');
            await Promise.all([refetchUsdce(), refetchPusd()]);
            onSuccess();
        } catch (err: any) {
            const msg = err?.shortMessage || err?.message || 'Conversion failed';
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
                    Convert USDC.e → pUSD (Trading Wallet)
                </div>
                <div className="ml-auto text-[10px] font-black uppercase tracking-wider text-[#C084FC] bg-[#9333EA]/15 border border-[#9333EA]/30 rounded px-1.5 py-0.5">
                    1:1 Onramp
                </div>
            </div>
            <p className="text-[12px] text-gray-400 leading-relaxed">
                Polymarket V2 settles in <span className="font-bold text-white">pUSD</span>, backed
                1:1 by USDC. This calls Polymarket's official <span className="font-bold text-white">CollateralOnramp</span>{' '}
                from your connected wallet — no slippage, no DEX. Output goes straight to your trading
                Safe. You'll pay gas in MATIC.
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
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="flex-1 bg-transparent outline-none text-[14px] font-bold text-white py-2.5 placeholder:text-gray-600"
                        disabled={submitting}
                    />
                    <button
                        onClick={setMax}
                        disabled={usdceValue <= 0.01 || submitting}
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
                {parsed > 0 && parsed <= usdceValue && (
                    <span>
                        You'll receive{' '}
                        <span className="text-white font-bold">{parsed.toFixed(2)} pUSD</span>
                        <span className="text-gray-600"> • 1:1 backed by USDC, no slippage</span>
                    </span>
                )}
                {parsed <= 0 && (
                    <span>
                        Available: ${fmtUsd(usdce?.formatted)} USDC.e •
                        Trading wallet pUSD: ${fmtUsd(pusd?.formatted)}
                    </span>
                )}
                {parsed > usdceValue && (
                    <span className="text-amber-300/90">
                        Amount exceeds USDC.e balance (${fmtUsd(usdce?.formatted)}).
                    </span>
                )}
            </div>
        </div>
    );
}

// ─── Native-USDC swap CTA ───────────────────────────────────────────────────

function NativeUsdcSwapCta({ address, isOpen }: { address: Address; isOpen: boolean }) {
    const { data } = useBalance({
        address,
        token: POLYGON_USDC_NATIVE,
        chainId: polygon.id,
        query: { enabled: isOpen, refetchInterval: isOpen ? 6000 : false },
    });
    const value = parseFloat(data?.formatted || '0');
    if (value <= 0.01) return null;

    return (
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
                        Connected wallet has ${fmtUsd(data?.formatted)} native USDC.
                    </div>
                </div>
            </div>
            <ExternalLink className="w-4 h-4 text-[#0094FF] shrink-0" />
        </a>
    );
}

// ─── Modal ──────────────────────────────────────────────────────────────────

export function DepositModal({ isOpen, onClose }: DepositModalProps) {
    const { address: eoaAddress } = useAccount();
    const { walletAddress: tradingAddress, isProxyWallet } = useTradingWallet();
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Transfer state
    const [transferAmount, setTransferAmount] = useState<string>('');
    const [isTransferring, setIsTransferring] = useState(false);
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();

    // Withdraw state (Safe → EOA, gasless via relayer)
    const [withdrawAmount, setWithdrawAmount] = useState<string>('');
    const [isWithdrawing, setIsWithdrawing] = useState(false);
    const [withdrawToken, setWithdrawToken] = useState<'usdc' | 'pusd'>('pusd');
    const { signTypedDataAsync } = useSignTypedData();

    // EOA's USDC.e balance — what's available to transfer into the Safe
    const { data: eoaUsdc, refetch: refetchEoaUsdc } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 6000 : false },
    });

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

    // EOA pUSD balance for post-withdraw refresh.
    const { refetch: refetchEoaPusd } = useBalance({
        address: eoaAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 6000 : false },
    });

    const eoaUsdcValue = parseFloat(eoaUsdc?.formatted || '0');
    const hasUsdcToTransfer = eoaUsdcValue > 0.01;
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
        if (eoaUsdc?.formatted) {
            setTransferAmount(parseFloat(eoaUsdc.formatted).toFixed(2));
        }
    };

    const parsedAmount = useMemo(() => {
        const n = parseFloat(transferAmount);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [transferAmount]);

    const canTransfer =
        showTransferRow &&
        parsedAmount > 0 &&
        parsedAmount <= eoaUsdcValue &&
        !isTransferring;

    const handleTransfer = async () => {
        if (!canTransfer || !tradingAddress) return;
        setIsTransferring(true);
        try {
            const amountRaw = parseUnits(parsedAmount.toFixed(6), 6);
            const hash = await writeContractAsync({
                address: POLYGON_USDC_E,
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
                description: `$${parsedAmount.toFixed(2)} USDC.e is now in your trading wallet.`,
            });
            setTransferAmount('');
            await refetchEoaUsdc();
        } catch (err: any) {
            const msg = err?.shortMessage || err?.message || 'Transfer failed';
            toast({
                title: 'Transfer failed',
                description: /user rejected|denied/i.test(msg) ? 'You cancelled the transaction.' : msg,
                variant: 'destructive',
            });
        } finally {
            setIsTransferring(false);
        }
    };

    // ─── Withdraw (Safe → EOA, relayer pays gas) ─────────────────────────────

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
        try {
            const amountRaw = parseUnits(parsedWithdrawAmount.toFixed(6), 6);
            const idempotencyKey = makeIdempotencyKey();

            // Phase 1: ask the relayer to build the SafeTx.
            const prepared = await relayerPrepareWithdraw({
                userAddress: eoaAddress as Address,
                safeAddress: tradingAddress,
                token: withdrawTokenAddress,
                recipient: eoaAddress as Address,
                amount: amountRaw.toString(),
                idempotencyKey,
            });

            // Phase 2: user signs the SafeTx EIP-712 payload (no gas).
            const signature = await signTypedDataAsync({
                domain: prepared.typedData.domain,
                types: prepared.typedData.types,
                primaryType: 'SafeTx',
                message: {
                    ...prepared.safeTx,
                    value: BigInt(prepared.safeTx.value),
                    safeTxGas: BigInt(prepared.safeTx.safeTxGas),
                    baseGas: BigInt(prepared.safeTx.baseGas),
                    gasPrice: BigInt(prepared.safeTx.gasPrice),
                    nonce: BigInt(prepared.safeTx.nonce),
                },
            });

            toast({
                title: 'Withdrawal submitted',
                description: 'Relayer is broadcasting your transaction…',
            });

            // Phase 3: relayer executes execTransaction on-chain.
            const result = await relayerSubmitWithdraw({
                userAddress: eoaAddress as Address,
                safeAddress: tradingAddress,
                token: withdrawTokenAddress,
                recipient: eoaAddress as Address,
                amount: amountRaw.toString(),
                safeTx: prepared.safeTx,
                signature,
                idempotencyKey,
            });

            if (publicClient && result.txHash) {
                await publicClient.waitForTransactionReceipt({ hash: result.txHash });
            }

            toast({
                title: 'Withdrawal complete',
                description: `$${parsedWithdrawAmount.toFixed(2)} ${withdrawTokenLabel} is now in your connected wallet.`,
            });
            setWithdrawAmount('');
            await Promise.all([refetchSafeUsdc(), refetchSafePusd(), refetchEoaUsdc(), refetchEoaPusd()]);
        } catch (err: any) {
            const msg = err?.shortMessage || err?.message || 'Withdrawal failed';
            toast({
                title: 'Withdrawal failed',
                description: /user rejected|denied/i.test(msg) ? 'You cancelled the signature.' : msg,
                variant: 'destructive',
            });
        } finally {
            setIsWithdrawing(false);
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

                    {/* Transfer-to-Safe row */}
                    {showTransferRow && (
                        <div className="bg-[#0094FF]/8 border border-[#0094FF]/25 rounded-2xl p-4 space-y-3">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg bg-[#0094FF]/20 flex items-center justify-center shrink-0">
                                    <ArrowDownToLine className="w-3.5 h-3.5 text-[#0094FF]" />
                                </div>
                                <div className="text-[13px] font-bold text-white">
                                    Move USDC.e to Trading Wallet
                                </div>
                            </div>
                            <p className="text-[12px] text-gray-400 leading-relaxed">
                                Transfer USDC.e from your connected wallet to your trading Safe. You'll need a small amount of MATIC in your connected wallet to pay gas for this one-time transfer.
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
                                        disabled={!hasUsdcToTransfer || isTransferring}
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
                                Available in connected wallet: ${fmtUsd(eoaUsdc?.formatted)} USDC.e
                            </div>
                        </div>
                    )}

                    {/* Withdraw-from-Safe row (gasless via relayer) */}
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
                                    Gasless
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
                                            Sending…
                                        </>
                                    ) : (
                                        'Withdraw'
                                    )}
                                </button>
                            </div>
                            <div className="text-[11px] text-gray-500">
                                Available in trading wallet: ${fmtUsd(selectedSafeFormatted)} {withdrawTokenLabel}
                            </div>
                        </div>
                    )}

                    {/* Native-USDC swap CTA — checks the EOA, since that's where users typically land */}
                    {eoaAddress && (
                        <NativeUsdcSwapCta address={eoaAddress} isOpen={isOpen} />
                    )}

                    {/* USDC.e → pUSD (V2 collateral) — Polymarket CollateralOnramp 1:1 wrap */}
                    {showTransferRow && eoaAddress && tradingAddress && (
                        <WrapToPusdSection
                            eoaAddress={eoaAddress as Address}
                            safeAddress={tradingAddress}
                            isOpen={isOpen}
                            onSuccess={() => {
                                refetchEoaUsdc();
                                refetchSafeUsdc();
                            }}
                        />
                    )}

                    {/* Warning */}
                    <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-[12px] text-amber-200/90 leading-relaxed">
                            Polymarket trades settle in <span className="font-bold">USDC.e</span> (bridged) on Polygon. Only send USDC.e on Polygon to these addresses, or deposit native USDC and swap first.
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
