import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { useAccount, useBalance, useWriteContract, usePublicClient, useWalletClient } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { encodeFunctionData, maxUint256, parseUnits, getAddress, type Address } from 'viem';
import { RelayClient, RelayerTxType } from '@polymarket/builder-relayer-client';
import {
    Copy,
    Check,
    AlertTriangle,
    ExternalLink,
    ArrowDownToLine,
    ArrowUpFromLine,
    ArrowUpRight,
    Loader2,
    Repeat,
    Zap,
    Wallet,
    ChevronDown,
    CheckCircle2,
    Circle,
    ArrowRight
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
import { useSupportedAssets, useBridgeDeposit, useBridgeStatus } from '~/hooks/use-bridge';
import type { BridgeAsset, BridgeToken, BridgeFlowStep } from '~/types';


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

    const accentBorder = accent === 'safe' ? 'border-[#0094FF]/40' : 'border-white/5';
    const accentLabel = accent === 'safe' ? 'text-[#0094FF]' : 'text-[#424b5a]';
    const isCopied = copiedKey === cardKey;

    return (
        <div className={`bg-[#0d0e12] border ${accentBorder} rounded-[24px] p-5 space-y-5 shadow-xl`}>
            <div className="flex items-center justify-between">
                <div className={`text-[12px] font-black tracking-[0.1em] uppercase ${accentLabel}`}>
                    {label}
                </div>
                <button
                    onClick={() => onCopy(address, cardKey)}
                    className="flex items-center gap-2 px-3 h-8 rounded-full bg-[#16171c] hover:bg-[#1c1d24] border border-white/5 text-[11px] font-bold text-white transition-all active:scale-[0.98]"
                >
                    {isCopied ? (
                        <>
                            <Check className="w-3.5 h-3.5 text-[#22C55E]" /> Copied
                        </>
                    ) : (
                        <>
                            <Copy className="w-3.5 h-3.5 text-gray-400" /> {shortAddr(address)}
                        </>
                    )}
                </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
                <div className="bg-[#16171c] rounded-xl p-2.5 border border-white/5 flex flex-col justify-center">
                    <div className="text-[10px] font-black tracking-[0.05em] uppercase text-[#C084FC] mb-1 opacity-90">
                        pUSD
                    </div>
                    <div className="text-[16px] font-bold text-white leading-tight">
                        ${fmtUsd(pusd?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5 border border-white/5 flex flex-col justify-center">
                    <div className="text-[10px] font-black tracking-[0.05em] uppercase text-[#22C55E] mb-1 opacity-90">
                        USDC.e
                    </div>
                    <div className="text-[16px] font-bold text-white leading-tight">
                        ${fmtUsd(usdc?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5 border border-white/5 flex flex-col justify-center">
                    <div className="text-[10px] font-black tracking-[0.05em] uppercase text-[#424b5a] mb-1 opacity-90">
                        USDC
                    </div>
                    <div className="text-[16px] font-bold text-white leading-tight">
                        ${fmtUsd(native?.formatted)}
                    </div>
                </div>
                <div className="bg-[#16171c] rounded-xl p-2.5 border border-white/5 flex flex-col justify-center">
                    <div className="text-[10px] font-black tracking-[0.05em] uppercase text-[#424b5a] mb-1 opacity-90">
                        MATIC
                    </div>
                    <div className="text-[16px] font-bold text-white leading-tight">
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
        <div className="bg-[#9333EA]/8 border border-[#9333EA]/30 rounded-2xl p-5 space-y-4 shadow-sm transition-all hover:bg-[#9333EA]/10">
            <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#9333EA]/20 flex items-center justify-center shrink-0 border border-[#9333EA]/30">
                    <Repeat className="w-4 h-4 text-[#C084FC]" />
                </div>
                <div className="text-[14px] font-bold text-white tracking-tight">
                    {title}
                </div>
                <div className="ml-auto text-[10px] font-black uppercase tracking-[0.1em] text-[#C084FC] bg-[#9333EA]/15 border border-[#9333EA]/30 rounded px-2 py-0.5 shadow-sm">
                    1:1
                </div>
            </div>
            <p className="text-[12px] text-gray-400 leading-relaxed opacity-90">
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
            <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                <div className="flex-1 flex items-center gap-3 bg-[#0d0e12] border border-white/10 rounded-xl px-4 focus-within:border-[#9333EA]/50 transition-colors h-[46px]">
                    <span className="text-[15px] font-bold text-gray-500">$</span>
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="flex-1 bg-transparent outline-none text-[15px] font-bold text-white py-2 placeholder:text-gray-600 w-full"
                        disabled={submitting}
                    />
                    <button
                        onClick={setMax}
                        disabled={sourceTokenBalance <= 0.01 || submitting}
                        className="text-[11px] font-black uppercase tracking-wider text-[#C084FC] hover:text-[#D8B4FE] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                        Max
                    </button>
                </div>
                <button
                    onClick={handleWrap}
                    disabled={!canWrap}
                    className="px-6 rounded-xl bg-[#9333EA] hover:bg-[#7E22CE] disabled:bg-[#9333EA]/40 disabled:text-white/40 disabled:cursor-not-allowed text-white text-[14px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 sm:min-w-[120px] h-[46px] justify-center shadow-lg shadow-purple-900/20"
                >
                    {submitting ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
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

// ─── Onboarding Stepper ──────────────────────────────────────────────────────
interface OnboardingStepperProps {
    currentStep: number;
}

function OnboardingStepper({ currentStep }: OnboardingStepperProps) {
    const steps = [
        { id: 1, label: 'Deploy' },
        { id: 2, label: 'Deposit' },
        { id: 3, label: 'Enable' },
        { id: 4, label: 'Approve' }
    ];

    return (
        <div className="flex items-center justify-between px-2 mb-8 mt-2">
            {steps.map((step, idx) => {
                const isDone = currentStep > step.id;
                const isActive = currentStep === step.id;

                return (
                    <React.Fragment key={step.id}>
                        <div className="flex flex-col items-center gap-2">
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-[13px] font-bold transition-all duration-500 border-2 ${isDone ? 'bg-green-500 border-green-500 text-white' :
                                isActive ? 'bg-blue-600 border-blue-600 text-white shadow-[0_0_20px_rgba(37,99,235,0.4)] scale-110' :
                                    'bg-[#16171c] border-white/10 text-gray-500'
                                }`}>
                                {isDone ? <Check className="w-5 h-5" /> : step.id}
                            </div>
                            <span className={`text-[10px] font-black uppercase tracking-wider transition-colors ${isActive ? 'text-blue-500' : isDone ? 'text-green-500' : 'text-gray-600'
                                }`}>
                                {step.label}
                            </span>
                        </div>
                        {idx < steps.length - 1 && (
                            <div className={`flex-1 h-[2px] mb-6 mx-2 transition-all duration-1000 ${isDone ? 'bg-green-500' : 'bg-white/10'
                                }`} />
                        )}
                    </React.Fragment>
                );
            })}
        </div>
    );
}

// ─── Modal ──────────────────────────────────────────────────────────────────

export function DepositModal({ isOpen, onClose }: DepositModalProps) {
    const { address: eoaAddress } = useAccount();
    const { walletAddress: tradingAddress, isProxyWallet } = useTradingWallet();
    const { trading, setTradingState } = useStore();
    const { triggerReResolution, bridgeRegisterWallet, deriveApiKeys, approveTokens } = useEnableTrading();
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const { data: walletClient } = useWalletClient();

    // Transfer state (connected wallet -> trading wallet)
    const [transferAmount, setTransferAmount] = useState<string>('');
    const [isTransferring, setIsTransferring] = useState(false);
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();

    // ─── Bridge Flow (Multi-chain) ───────────────────────────────────────────
    const { data: supportedAssets, isLoading: loadingAssets } = useSupportedAssets();
    const bridgeDeposit = useBridgeDeposit();

    const [selectedChain, setSelectedChain] = useState<string>('');
    const [selectedToken, setSelectedToken] = useState<(BridgeToken & { minCheckoutUsd: number }) | null>(null);
    const [bridgeAmount, setBridgeAmount] = useState<string>('');
    const [depositAddresses, setDepositAddresses] = useState<any>(null);
    const [isBridging, setIsBridging] = useState(false);
    const [bridgeStep, setBridgeStep] = useState<BridgeFlowStep>('selection');
    const [initialSafePusd, setInitialSafePusd] = useState<number>(0);

    const chains = useMemo(() => {
        if (!supportedAssets) return [];
        const unique = new Set<string>();
        return supportedAssets.filter(a => {
            if (unique.has(a.chainName)) return false;
            unique.add(a.chainName);
            return true;
        }).map(a => ({ name: a.chainName, id: a.chainId }));
    }, [supportedAssets]);

    const availableTokens = useMemo(() => {
        if (!supportedAssets || !selectedChain) return [];
        return supportedAssets
            .filter(a => a.chainName === selectedChain)
            .map(a => ({ ...a.token, minCheckoutUsd: a.minCheckoutUsd }));
    }, [supportedAssets, selectedChain]);

    const selectedAssetChainId = useMemo(() => {
        if (!selectedChain || !supportedAssets) return null;
        const asset = supportedAssets.find(a => a.chainName === selectedChain);
        // Map large non-EVM IDs (like Solana) to null for balance checking
        const cid = asset ? parseInt(asset.chainId) : null;
        return cid && cid < 1000000000 ? cid : null;
    }, [selectedChain, supportedAssets]);

    const { data: selectedTokenBalance, refetch: refetchSelectedTokenBalance } = useBalance({
        address: eoaAddress,
        token: (selectedToken?.address as Address) || undefined,
        chainId: selectedAssetChainId || undefined,
        query: {
            enabled: isOpen && !!eoaAddress && !!selectedToken && !!selectedAssetChainId,
            refetchInterval: isOpen ? 10000 : false
        },
    });

    const handleChainChange = (chainName: string) => {
        setSelectedChain(chainName);
        setSelectedToken(null);
    };


    const handleInitiateBridge = async () => {
        if (!tradingAddress || !selectedToken || !selectedChain) return;

        setIsBridging(true);
        setBridgeStep('preparing');
        setInitialSafePusd(parseFloat(safePusd?.formatted || '0'));

        try {
            // 1. Get bridge deposit addresses
            const addresses = await bridgeDeposit.mutateAsync(tradingAddress);
            setDepositAddresses(addresses);
            const target = (addresses as any).address?.evm || (addresses as any).evm;

            if (!target) throw new Error('No bridge address returned');

            // 2. Check if we can do a direct wallet transfer
            const hasBalance = parseFloat(selectedTokenBalance?.formatted || '0') >= parseFloat(bridgeAmount);
            const isEvm = !!selectedAssetChainId;

            if (hasBalance && isEvm && walletClient) {
                setBridgeStep('sign');

                // 3. Ensure correct network
                if (walletClient.chain.id !== selectedAssetChainId) {
                    try {
                        await (walletClient as any).switchChain({ id: selectedAssetChainId });
                    } catch (err) {
                        throw new Error(`Please switch your wallet to ${selectedChain} to continue.`);
                    }
                }

                // 4. Trigger transfer
                const amountRaw = parseUnits(bridgeAmount, selectedToken.decimals);
                const hash = await writeContractAsync({
                    address: selectedToken.address as Address,
                    abi: ERC20_TRANSFER_ABI,
                    functionName: 'transfer',
                    args: [target as Address, amountRaw],
                    chainId: selectedAssetChainId,
                });

                setBridgeStep('bridging');

                if (publicClient) {
                    await publicClient.waitForTransactionReceipt({ hash });
                }

                toast({
                    title: 'Transfer Sent',
                    description: 'Funds are bridging. They will appear as pUSD shortly.',
                });

                // Start polling for status
                setBridgeStep('converting');
            } else {
                // Fallback to manual deposit if no balance or non-EVM
                setBridgeStep('deposit' as any); // Use 'deposit' as legacy fallback name or update UI
            }
        } catch (err: any) {
            setBridgeStep('failed');
            toast({
                title: 'Deposit Failed',
                description: err?.message || 'Failed to initialize bridge.',
                variant: 'destructive',
            });
        } finally {
            setIsBridging(false);
        }
    };


    const resetBridge = () => {
        setBridgeStep('selection');
        setDepositAddresses(null);
        setBridgeAmount('');
    };

    const { data: status } = useBridgeStatus(tradingAddress, isOpen);


    const [withdrawAmount, setWithdrawAmount] = useState<string>('');
    const [isWithdrawing, setIsWithdrawing] = useState(false);
    const [withdrawToken, setWithdrawToken] = useState<'usdc' | 'pusd'>('pusd');
    const [withdrawStatus, setWithdrawStatus] = useState<string | null>(null);

    // Build a relayer client bound to the current wallet signer — same host/chainId
    // used in useEnableTrading for gasless approvals.
    const getRelayerClient = useCallback(() => {
        if (!walletClient) throw new Error('Wallet signer not ready. Please reconnect your wallet.');
        const host = typeof window !== 'undefined' ? `${window.location.origin}/api/relayer` : '/api/relayer';
        const chainId = walletClient.chain?.id || 137;

        // Use SAFE as default initialization; the specific execution methods 
        // (like executeDepositWalletBatch) handle their own domain logic internally.
        // The 4th argument in this SDK version is BuilderConfig, which we leave undefined.
        return new RelayClient(host, chainId, walletClient as any, undefined, RelayerTxType.SAFE);
    }, [walletClient, trading.signatureType, tradingAddress]);

    // EOA's USDC.e balance — source for optional USDC.e -> pUSD conversion
    const { data: eoaUsdc, refetch: refetchEoaUsdc } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_E,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 6000 : false },
    });

    // EOA's native USDC balance — for quick conversion to pUSD
    const { data: eoaUsdcNative, refetch: refetchEoaUsdcNative } = useBalance({
        address: eoaAddress,
        token: POLYGON_USDC_NATIVE,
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

    // EOA's native MATIC balance — required to pay gas for the direct pUSD transfer tx.
    const { data: eoaMatic } = useBalance({
        address: eoaAddress,
        chainId: polygon.id,
        query: { enabled: isOpen && !!eoaAddress, refetchInterval: isOpen ? 10000 : false },
    });
    const eoaMaticValue = parseFloat(eoaMatic?.formatted || '0');
    const hasEnoughMatic = eoaMaticValue >= 0.0005;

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

    // Auto-advance stepper based on bridge status polling & balance detection
    React.useEffect(() => {
        if (bridgeStep === 'bridging' && status?.deposits && status.deposits.length > 0) {
            setBridgeStep('converting');
        }

        const currentSafePusd = parseFloat(safePusd?.formatted || '0');
        const balanceArrived = currentSafePusd > initialSafePusd;
        const bridgeReportedDone = status?.status === 'completed';

        if ((bridgeStep === 'converting' || bridgeStep === 'bridging' || bridgeStep === 'sign') && (bridgeReportedDone || balanceArrived)) {
            setBridgeStep('completed');
            refetchSafePusd();
            toast({
                title: 'Funds Arrived!',
                description: 'Your deposit has been successfully converted to pUSD and is ready for trading.',
                className: 'bg-green-600 border-green-500 text-white font-semibold',
            });
        }
    }, [status, bridgeStep, refetchSafePusd, safePusd, initialSafePusd]);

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
        setWithdrawStatus(null);
        try {
            const amountRaw = parseUnits(parsedWithdrawAmount.toFixed(6), 6);

            // Build the ERC-20 transfer call data: transfer(to, amount)
            // This will be executed *from the Safe* via the relayer, so no MATIC needed.
            const transferData = encodeFunctionData({
                abi: ERC20_TRANSFER_ABI,
                functionName: 'transfer',
                args: [eoaAddress as Address, amountRaw],
            });

            const relayer = getRelayerClient();

            // 1. Ensure the trading wallet is deployed.
            // If the store says it's not deployed, double-check on-chain.
            let isDeployed = trading.isProxyDeployed;
            if (!isDeployed && publicClient && tradingAddress) {
                const code = await publicClient.getBytecode({ address: tradingAddress });
                if (code && code.length > 2) {
                    isDeployed = true;
                    setTradingState('isProxyDeployed', true);
                }
            }

            // 2. If still not deployed, trigger deployment via the relayer.
            if (!isDeployed) {
                setWithdrawStatus('Deploying wallet…');
                try {
                    const deployResp = trading.signatureType === 3
                        ? await relayer.deployDepositWallet()
                        : await relayer.deploy();
                    await deployResp.wait();

                    // Polling loop: Wait for bytecode to be visible (Polygon indexing can be slow)
                    if (publicClient && tradingAddress) {
                        for (let i = 0; i < 10; i++) {
                            const code = await publicClient.getBytecode({ address: tradingAddress });
                            if (code && code.length > 2) {
                                isDeployed = true;
                                break;
                            }
                            await new Promise(res => setTimeout(res, 2000));
                        }
                    }

                    setTradingState('isProxyDeployed', true);
                } catch (deployErr: any) {
                    console.error('[Withdraw] Deployment failed:', deployErr);
                    const msg = String(deployErr.message || deployErr).toLowerCase();
                    if (!msg.includes('already deployed') && !msg.includes('safe exists')) {
                        throw deployErr;
                    }
                    setTradingState('isProxyDeployed', true);
                }
            }

            setWithdrawStatus('Requesting relayer…');

            let relayed;
            if (trading.signatureType === 3) {
                // Type 3: Deposit Wallet (ERC-1271)
                const deadline = Math.floor(Date.now() / 1000 + 3600).toString(); // 1 hour deadline
                try {
                    relayed = await relayer.executeDepositWalletBatch(
                        [{ target: getAddress(withdrawTokenAddress), data: transferData, value: '0' }],
                        getAddress(tradingAddress),
                        deadline
                    );
                } catch (batchErr: any) {
                    console.error('[Withdraw] Batch execution failed:', batchErr);
                    // If MetaMask rejects the Deposit Wallet domain, try the standard Safe execution path as a fallback.
                    // This can happen if the relayer backend sees the account as a Safe despite the local type setting.
                    if (String(batchErr).includes('internal accounts')) {
                        relayed = await relayer.execute(
                            [{ to: getAddress(withdrawTokenAddress), data: transferData, value: '0' }],
                            `Withdraw ${parsedWithdrawAmount.toFixed(2)} ${withdrawTokenLabel} to connected wallet`,
                        );
                    } else {
                        throw batchErr;
                    }
                }
            } else {
                // Type 2: Gnosis Safe (Default)
                relayed = await relayer.execute(
                    [{ to: getAddress(withdrawTokenAddress), data: transferData, value: '0' }],
                    `Withdraw ${parsedWithdrawAmount.toFixed(2)} ${withdrawTokenLabel} to connected wallet`,
                );
            }

            setWithdrawStatus('Confirming…');
            const result = await relayed.wait();

            if (!result?.transactionHash) {
                throw new Error('Transaction submitted but not yet confirmed. Please check your trading wallet balance in a moment.');
            }

            toast({
                title: 'Withdrawal complete ✓',
                description: `$${parsedWithdrawAmount.toFixed(2)} ${withdrawTokenLabel} sent to your connected wallet.`,
            });

            setWithdrawAmount('');
            // Refresh all relevant balances so UI updates without a page reload.
            await Promise.all([refetchSafePusd(), refetchSafeUsdc(), refetchEoaPusd()]);
        } catch (err: any) {
            const raw = err?.shortMessage || err?.message || 'Withdrawal failed';
            const isUserCancel = /user rejected|denied|cancelled/i.test(raw);
            toast({
                title: isUserCancel ? 'Withdrawal cancelled' : 'Withdrawal failed',
                description: isUserCancel
                    ? 'You cancelled the transaction.'
                    : raw.length > 140 ? raw.slice(0, 140) + '…' : raw,
                variant: 'destructive',
            });
        } finally {
            setIsWithdrawing(false);
            setWithdrawStatus(null);
        }
    };

    const getChainAddress = () => {
        if (!depositAddresses) return 'Loading…';

        // The API returns the addresses inside an 'address' property
        const addrs = (depositAddresses as any).address || depositAddresses;

        if (!selectedChain) return null;

        const lowerChain = selectedChain.toLowerCase();

        let targetAddr = '';

        if (lowerChain.includes('solana')) targetAddr = addrs.svm;
        else if (lowerChain.includes('bitcoin')) targetAddr = addrs.btc;
        else if (lowerChain.includes('tron')) targetAddr = addrs.tvm;
        else targetAddr = addrs.evm;

        return targetAddr || 'Address not found';
    };


    // Quick Convert Logic (Auto-convert USDC/USDC.e on Polygon)
    const [isQuickConverting, setIsQuickConverting] = useState(false);
    const nativeUsdcValue = parseFloat(eoaUsdcNative?.formatted || '0');
    const usdceValue = parseFloat(eoaUsdc?.formatted || '0');
    const hasAnyUsdc = nativeUsdcValue > 0.1 || usdceValue > 0.1;

    const handleQuickConvert = async (tokenType: 'usdc' | 'usdce') => {
        if (!tradingAddress) return;
        setIsQuickConverting(true);
        try {
            const tokenAddr = tokenType === 'usdc' ? POLYGON_USDC_NATIVE : POLYGON_USDC_E;
            const tokenBalance = tokenType === 'usdc' ? eoaUsdcNative : eoaUsdc;
            const amountRaw = tokenBalance?.value || 0n;

            if (amountRaw === 0n) return;

            // 1. Get bridge deposit address (EVM)
            const addresses = await bridgeDeposit.mutateAsync(tradingAddress);
            const target = (addresses as any).address?.evm || (addresses as any).evm;

            if (!target) throw new Error('No bridge address returned');

            // 2. Trigger transfer
            const hash = await writeContractAsync({
                address: tokenAddr,
                abi: ERC20_TRANSFER_ABI,
                functionName: 'transfer',
                args: [target as Address, amountRaw],
            });

            toast({
                title: 'Conversion started',
                description: 'Bridging your funds to pUSD…',
            });

            if (publicClient) {
                await publicClient.waitForTransactionReceipt({ hash });
            }

            toast({
                title: 'Transfer successful',
                description: 'Funds are being converted to pUSD. They will appear in your trading wallet shortly.',
            });

            await Promise.all([refetchEoaUsdc(), refetchEoaUsdcNative()]);
        } catch (err: any) {
            toast({
                title: 'Conversion failed',
                description: err?.message || 'Failed to trigger conversion',
                variant: 'destructive',
            });
        } finally {
            setIsQuickConverting(false);
        }
    };

    React.useEffect(() => {
        if (status?.status === 'completed') {
            toast({
                title: 'Bridge Deposit Confirmed',
                description: 'Your funds have been converted to pUSD and are ready for trading.',
            });
            // Refresh all relevant balances
            Promise.all([
                refetchSafePusd(),
                refetchSafeUsdc(),
                refetchEoaPusd(),
                refetchEoaUsdc(),
                triggerReResolution()
            ]).catch(console.error);
        }
    }, [status?.status, refetchSafePusd, refetchSafeUsdc, refetchEoaPusd, refetchEoaUsdc, triggerReResolution]);


    // Onboarding State Logic
    const isStep1Done = trading.isProxyDeployed && !!tradingAddress;
    const isStep2Done = isStep1Done && (safePusdValue > 0 || (safePusd?.value !== undefined && safePusd.value > 0n));
    const isStep3Done = isStep2Done && trading.isApiEnabled;
    const isStep4Done = isStep3Done && trading.isTokensApproved;

    const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(() => {
        return trading.hasCompletedOnboarding || (trading.isProxyDeployed && trading.isApiEnabled && trading.isTokensApproved && safePusdValue > 0);
    });

    React.useEffect(() => {
        if (hasCompletedOnboarding && !trading.hasCompletedOnboarding) {
            setTradingState('hasCompletedOnboarding', true);
        }
    }, [hasCompletedOnboarding, trading.hasCompletedOnboarding, setTradingState]);

    const isFreshUser = !hasCompletedOnboarding || !trading.isProxyDeployed || !trading.isApiEnabled || !trading.isTokensApproved;

    // Determine view: 'onboarding' | 'funding'
    // If step 1 done but step 2 NOT done (needs deposit), show funding.
    // const view = isFreshUser
    //     ? (isStep1Done && !isStep2Done ? 'funding' : 'onboarding')
    //     : 'funding';

    // Action handlers for onboarding
    const [isDeploying, setIsDeploying] = useState(false);
    const [isEnabling, setIsEnabling] = useState(false);
    const [isApproving, setIsApproving] = useState(false);

    const handleDeploy = async () => {
        setIsDeploying(true);
        try {
            await bridgeRegisterWallet();
        } catch (e) {
            console.error(e);
        } finally {
            setIsDeploying(false);
        }
    };

    const [provisioningTimeElapsed, setProvisioningTimeElapsed] = useState(0);
    const isWaitingForProxy = trading.nextRequiredAction === 'wait_proxy' || trading.onboardingStatus === 'waiting_for_proxy';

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

    const handleEnable = async () => {
        setIsEnabling(true);
        try {
            await deriveApiKeys();
            await triggerReResolution();
        } catch (e) {
            console.error(e);
        } finally {
            setIsEnabling(false);
        }
    };

    const handleApprove = async () => {
        setIsApproving(true);
        try {
            await approveTokens();
            await triggerReResolution();
        } catch (e) {
            console.error(e);
        } finally {
            setIsApproving(false);
        }
    };

    const handleOnboardingComplete = () => {
        setHasCompletedOnboarding(true);
        onClose();
    };

    const currentStep = isStep4Done ? 5 : (isStep3Done ? 4 : (isStep2Done ? 3 : (isStep1Done ? 2 : 1)));

    if (!tradingAddress) return null;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[500px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[28px] p-0 overflow-hidden shadow-[0_32px_64px_-12px_rgba(0,0,0,0.6)] flex flex-col max-h-[85vh] my-8">
                <DialogHeader className="px-8 pt-8 pb-2">
                    <DialogTitle className="text-[24px] font-bold text-white tracking-tight">
                        {isFreshUser && !hasCompletedOnboarding ? 'Welcome to Polymarket' : 'Deposit & Withdraw'}
                    </DialogTitle>
                    <DialogDescription className="text-[14px] text-gray-400 mt-2.5 font-medium leading-relaxed opacity-90">
                        {isFreshUser && !hasCompletedOnboarding
                            ? 'Complete these quick steps to set up your gasless trading account and start trading.'
                            : 'Manage funds in your gasless trading wallet (Safe). Orders settle from your trading wallet, while deposits and withdrawals bridge to your connected wallet.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="px-8 pt-4 pb-16 space-y-7 overflow-y-auto flex-1 [&::-webkit-scrollbar]:hidden [ms-overflow-style:none] [scrollbar-width:none]">
                    {/* Stepper */}
                    {isFreshUser && !hasCompletedOnboarding && (
                        <OnboardingStepper currentStep={currentStep} />
                    )}

                    {/* Action Cards for Onboarding */}
                    {isFreshUser && !hasCompletedOnboarding && (
                        <div className="space-y-4">
                            {currentStep === 1 && (
                                <div className="bg-blue-600/10 border border-blue-600/30 rounded-2xl p-6 text-center space-y-4 shadow-xl">
                                    <div className="w-14 h-14 bg-blue-600/20 rounded-full flex items-center justify-center mx-auto border border-blue-600/30">
                                        <Wallet className="w-7 h-7 text-blue-500" />
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="text-white font-bold text-[18px]">Deploy Trading Wallet</h4>
                                        <p className="text-gray-400 text-[13px] leading-relaxed">
                                            {isWaitingForProxy
                                                ? `Deploying deposit wallet (${provisioningTimeElapsed}s)... No signature required — the relayer deploys it for you.`
                                                : 'Deploy your deposit wallet via the Polymarket relayer. No signature or gas required from your wallet.'}
                                        </p>
                                    </div>
                                    <button
                                        onClick={handleDeploy}
                                        disabled={isDeploying}
                                        className="w-full h-[52px] bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-2xl transition-all shadow-xl shadow-blue-900/40 active:scale-[0.98] flex items-center justify-center gap-2"
                                    >
                                        {isDeploying ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Deploy Wallet'}
                                    </button>
                                </div>
                            )}

                            {currentStep === 2 && (
                                <div className="space-y-4">
                                    <div className="bg-green-500/10 border border-green-500/30 rounded-2xl p-4 text-center">
                                        <p className="text-green-400 text-[13px] font-semibold uppercase tracking-wider">
                                            Deposit pUSD to your Trading Wallet below
                                        </p>
                                    </div>
                                </div>
                            )}

                            {currentStep === 3 && (
                                <div className="bg-blue-600/10 border border-blue-600/30 rounded-2xl p-6 text-center space-y-4 shadow-xl">
                                    <div className="w-14 h-14 bg-blue-600/20 rounded-full flex items-center justify-center mx-auto border border-blue-600/30">
                                        <Zap className="w-7 h-7 text-blue-500" />
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="text-white font-bold text-[18px]">Enable Trading</h4>
                                        <p className="text-gray-400 text-[13px] leading-relaxed">Sign a message to generate your CLOB API keys (on-chain credentials for trading).</p>
                                    </div>
                                    <button
                                        onClick={handleEnable}
                                        disabled={isEnabling}
                                        className="w-full h-[52px] bg-blue-600 hover:bg-blue-500 text-white font-black rounded-2xl transition-all shadow-xl shadow-blue-900/40 active:scale-[0.98] flex items-center justify-center gap-2"
                                    >
                                        {isEnabling ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enable Trading'}
                                    </button>
                                </div>
                            )}

                            {currentStep === 4 && (
                                <div className="bg-blue-600/10 border border-blue-600/30 rounded-2xl p-6 text-center space-y-4 shadow-xl">
                                    <div className="w-14 h-14 bg-blue-600/20 rounded-full flex items-center justify-center mx-auto border border-blue-600/30">
                                        <CheckCircle2 className="w-7 h-7 text-blue-500" />
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="text-white font-bold text-[18px]">Approve Tokens</h4>
                                        <p className="text-gray-400 text-[13px] leading-relaxed">
                                            {trading.signatureType === 3
                                                ? 'Grant your deposit wallet permission to spend pUSD and outcome tokens. Sign one batch — no gas.'
                                                : 'Grant your trading wallet permission to use pUSD and outcome tokens.'}
                                        </p>
                                    </div>
                                    <button
                                        onClick={handleApprove}
                                        disabled={isApproving}
                                        className="w-full h-[52px] bg-blue-600 hover:bg-blue-500 text-white font-black rounded-2xl transition-all shadow-xl shadow-blue-900/40 active:scale-[0.98] flex items-center justify-center gap-2"
                                    >
                                        {isApproving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Approve Tokens'}
                                    </button>
                                </div>
                            )}

                            {currentStep === 5 && (
                                <button
                                    onClick={handleOnboardingComplete}
                                    className="w-full h-[52px] bg-green-600 hover:bg-green-500 text-white font-bold rounded-2xl transition-all shadow-xl shadow-green-900/40 active:scale-[0.98]"
                                >
                                    Start Trading
                                </button>
                            )}
                        </div>
                    )}

                    {/* Trading Safe (proxy) */}
                    {(isProxyWallet || trading.isProxyDeployed) && (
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

                    {/* Deposit Sections (Always for returning, or on Step 2 for new) */}
                    {(!isFreshUser || hasCompletedOnboarding || currentStep === 2) && (
                        <>
                            {/* Bridge Funds (Multi-chain) */}
                            <div className="bg-[#1e293b]/30 border border-[#334155]/50 rounded-2xl p-5 space-y-4 shadow-sm">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-[#3b82f6]/20 flex items-center justify-center shrink-0 border border-[#3b82f6]/30">
                                            <ExternalLink className="w-4 h-4 text-[#3b82f6]" />
                                        </div>
                                        <div className="text-[14px] font-bold text-white tracking-tight">
                                            Deposit Funds
                                        </div>
                                    </div>
                                    <div className="text-[10px] font-black uppercase tracking-[0.1em] text-[#3b82f6] bg-[#3b82f6]/10 border border-[#3b82f6]/25 rounded px-2 py-0.5 shadow-sm">
                                        Multi-Chain
                                    </div>
                                </div>

                                <p className="text-[12px] text-gray-400 leading-relaxed opacity-90 px-1">
                                    Bridge assets from Ethereum, Solana, Base, and more. All deposits are <span className="text-[#3b82f6] font-bold">automatically converted to pUSD</span> on Polygon.
                                </p>

                                {bridgeStep === 'selection' && (
                                    <div className="space-y-3 py-1">
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 ml-1">Source Chain</label>
                                                <div className="relative group">
                                                    <select
                                                        value={selectedChain}
                                                        onChange={(e) => handleChainChange(e.target.value)}
                                                        className="w-full h-[42px] bg-[#0d0e12] border border-white/10 hover:border-white/20 rounded-xl px-4 text-[13px] font-bold text-white outline-none appearance-none cursor-pointer transition-all focus:ring-1 focus:ring-blue-500/50"
                                                    >
                                                        <option value="" disabled className="bg-[#1a1c20]">{loadingAssets ? 'Loading...' : 'Select Chain'}</option>
                                                        {chains.map(c => (
                                                            <option key={c.id} value={c.name} className="bg-[#1a1c20]">{c.name}</option>
                                                        ))}
                                                    </select>
                                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-600 group-hover:text-gray-400 transition-colors">
                                                        <ChevronDown className="w-3 h-3" />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 ml-1">Token</label>
                                                <div className="relative group">
                                                    <select
                                                        value={selectedToken?.symbol || ''}
                                                        onChange={(e) => {
                                                            const token = availableTokens.find(t => t.symbol === e.target.value);
                                                            if (token) setSelectedToken(token);
                                                        }}
                                                        disabled={!selectedChain}
                                                        className="w-full h-[42px] bg-[#0d0e12] border border-white/10 hover:border-white/20 rounded-xl px-4 text-[13px] font-bold text-white outline-none appearance-none cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed focus:ring-1 focus:ring-blue-500/50"
                                                    >
                                                        <option value="" disabled className="bg-[#1a1c20]">Select Token</option>
                                                        {availableTokens.map(t => (
                                                            <option key={t.symbol} value={t.symbol} className="bg-[#1a1c20]">{t.symbol}</option>
                                                        ))}
                                                    </select>
                                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-600 group-hover:text-gray-400 transition-colors">
                                                        <ChevronDown className="w-3 h-3" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bg-[#0d0e12] border border-white/10 rounded-2xl p-4 flex flex-col gap-1 focus-within:border-white/20 transition-all">
                                            <div className="flex justify-between items-center mb-1">
                                                <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 ml-1">Amount</label>
                                                {selectedToken && (
                                                    <span className="text-[10px] font-bold text-blue-500/80 uppercase">
                                                        Wallet: {selectedTokenBalance?.formatted?.slice(0, 8) || '0.00'} {selectedToken.symbol}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-[18px] font-black text-gray-600">$</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    inputMode="decimal"
                                                    placeholder="0.00"
                                                    value={bridgeAmount}
                                                    onChange={(e) => setBridgeAmount(e.target.value)}
                                                    className="flex-1 bg-transparent outline-none text-[18px] font-black text-white py-1 placeholder:text-gray-800 w-full"
                                                />
                                                {selectedToken && (
                                                    <div className="bg-white/5 px-2 py-1 rounded-md border border-white/5">
                                                        <span className="text-[9px] font-black text-gray-500 uppercase">Min ${selectedToken.minCheckoutUsd}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            onClick={handleInitiateBridge}
                                            disabled={!selectedChain || !selectedToken || parseFloat(bridgeAmount || '0') < (selectedToken?.minCheckoutUsd || 0) || isBridging}
                                            className="w-full h-[52px] rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/20 disabled:text-white/20 disabled:cursor-not-allowed text-white text-[15px] font-black transition-all active:scale-[0.98] flex items-center justify-center gap-2 shadow-2xl shadow-blue-900/40"
                                        >
                                            {isBridging ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Deposit to Trading Wallet'}
                                        </button>

                                        <p className="text-center text-[10px] font-bold text-gray-600 px-6 leading-relaxed uppercase tracking-tighter">
                                            Auto-converting {selectedToken?.symbol || 'assets'} to pUSD on Polygon.
                                        </p>
                                    </div>
                                )}


                                {bridgeStep !== 'selection' && (
                                    <div className="space-y-6 py-2">
                                        {/* Stepper */}
                                        <div className="flex items-center justify-between px-2">
                                            {[
                                                { id: 'preparing', label: 'Bridge' },
                                                { id: 'sign', label: 'Sign' },
                                                { id: 'bridging', label: 'Wait' },
                                                { id: 'converting', label: 'Convert' },
                                                { id: 'completed', label: 'Done' }
                                            ].map((s, idx, arr) => {
                                                const stepOrder = ['selection', 'preparing', 'sign', 'bridging', 'converting', 'completed'];
                                                const currentIdx = stepOrder.indexOf(bridgeStep);
                                                const targetIdx = stepOrder.indexOf(s.id);

                                                const isDone = currentIdx > targetIdx || bridgeStep === 'completed';
                                                const isActive = bridgeStep === s.id;

                                                return (
                                                    <React.Fragment key={s.id}>
                                                        <div className="flex flex-col items-center gap-2">
                                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold transition-all duration-500 ${isDone ? 'bg-green-500 text-white' :
                                                                isActive ? 'bg-blue-500 text-white shadow-[0_0_15px_rgba(59,130,246,0.5)] animate-pulse' :
                                                                    'bg-white/10 text-gray-500'
                                                                }`}>
                                                                {isDone ? <Check className="w-4 h-4" /> : idx + 1}
                                                            </div>
                                                            <span className={`text-[9px] font-black uppercase tracking-tight ${isActive ? 'text-blue-400' : isDone ? 'text-green-400' : 'text-gray-600'}`}>
                                                                {s.label}
                                                            </span>
                                                        </div>
                                                        {idx < arr.length - 1 && (
                                                            <div className={`flex-1 h-[2px] mb-6 transition-all duration-1000 ${isDone ? 'bg-green-500' : 'bg-white/10'}`} />
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </div>

                                        {/* Active Step Content */}
                                        <div className="bg-[#0d0e12] border border-white/5 rounded-2xl p-6 text-center space-y-4">
                                            {(bridgeStep === 'preparing' || isBridging) && (
                                                <>
                                                    <div className="w-12 h-12 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto border border-blue-500/20">
                                                        <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h4 className="text-white font-bold text-[15px]">Initialising Bridge</h4>
                                                        <p className="text-gray-400 text-[13px] leading-relaxed">Getting your unique {selectedChain} deposit address from Polymarket...</p>
                                                    </div>
                                                </>
                                            )}

                                            {bridgeStep === 'sign' && (
                                                <>
                                                    <div className="w-12 h-12 bg-yellow-500/10 rounded-full flex items-center justify-center mx-auto border border-yellow-500/20">
                                                        <Wallet className="w-6 h-6 text-yellow-500 animate-pulse" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h4 className="text-white font-bold text-[15px]">Action Required</h4>
                                                        <p className="text-gray-400 text-[13px] leading-relaxed">Please confirm the deposit of {bridgeAmount} {selectedToken?.symbol} in your wallet.</p>
                                                    </div>
                                                </>
                                            )}

                                            {bridgeStep === 'bridging' && (
                                                <>
                                                    <div className="w-12 h-12 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto border border-blue-500/20">
                                                        <ArrowUpRight className="w-6 h-6 text-blue-500 animate-bounce" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h4 className="text-white font-bold text-[15px]">Bridging Assets</h4>
                                                        <p className="text-gray-400 text-[13px] leading-relaxed">Waiting for network confirmation. This usually takes 5-15 mins.</p>
                                                    </div>
                                                    {status?.deposits && status.deposits.length > 0 && (
                                                        <div className="bg-blue-500/5 border border-blue-500/10 rounded-xl p-3">
                                                            <span className="text-[11px] font-bold text-blue-400 animate-pulse">Deposit of {status.deposits[0].amount} detected!</span>
                                                        </div>
                                                    )}
                                                </>
                                            )}

                                            {bridgeStep === 'converting' && (
                                                <>
                                                    <div className="w-12 h-12 bg-purple-500/10 rounded-full flex items-center justify-center mx-auto border border-purple-500/20">
                                                        <Zap className="w-6 h-6 text-purple-500 animate-pulse" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h4 className="text-white font-bold text-[15px]">Converting to pUSD</h4>
                                                        <p className="text-gray-400 text-[13px] leading-relaxed">Deposit detected! Converting your {selectedToken?.symbol} to pUSD for trading.</p>
                                                    </div>
                                                </>
                                            )}

                                            {bridgeStep === 'completed' && (
                                                <div className="py-4 space-y-6 relative overflow-hidden">
                                                    {/* Celebratory Background Elements */}
                                                    <div className="absolute inset-0 pointer-events-none">
                                                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 bg-green-500/20 rounded-full blur-[40px] animate-pulse" />
                                                    </div>

                                                    <div className="relative">
                                                        <div className="w-16 h-16 bg-green-500/10 rounded-2xl flex items-center justify-center mx-auto border border-green-500/20 shadow-[0_0_20px_rgba(34,197,94,0.2)] animate-bounce">
                                                            <Check className="w-8 h-8 text-green-500" />
                                                        </div>
                                                    </div>

                                                    <div className="space-y-2 relative">
                                                        <h4 className="text-[20px] font-black text-white tracking-tight">Deposit Success!</h4>
                                                        <p className="text-gray-400 text-[13px] leading-relaxed max-w-[200px] mx-auto font-medium">
                                                            Your funds are now ready in your <span className="text-white font-bold">Trading Wallet</span>.
                                                        </p>
                                                    </div>

                                                    <div className="pt-2">
                                                        <button
                                                            onClick={() => { setBridgeStep('selection'); setBridgeAmount(''); }}
                                                            className="w-full h-[52px] bg-green-600 hover:bg-green-500 text-white text-[15px] font-black rounded-2xl transition-all shadow-xl shadow-green-900/30 active:scale-[0.98]"
                                                        >
                                                            Start Trading
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {bridgeStep === 'deposit' && (
                                                <div className="space-y-4 text-left">
                                                    <div className="flex items-center justify-between">
                                                        <div className="text-[11px] font-black uppercase text-gray-500 tracking-wider">Manual Deposit Address</div>
                                                        <button onClick={resetBridge} className="text-[10px] text-[#3b82f6] hover:underline font-bold">Change</button>
                                                    </div>
                                                    <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
                                                        <div className="text-[13px] font-mono text-blue-400 break-all select-all bg-black/40 p-3 rounded-lg border border-white/5">
                                                            {getChainAddress()}
                                                        </div>
                                                        <button
                                                            onClick={() => handleCopy(getChainAddress() || '', 'bridge-addr')}
                                                            className="w-full h-[40px] bg-white/5 hover:bg-white/10 text-white text-[12px] font-bold rounded-lg transition-all border border-white/10 flex items-center justify-center gap-2"
                                                        >
                                                            {copiedKey === 'bridge-addr' ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                                                            {copiedKey === 'bridge-addr' ? 'Copied!' : 'Copy Address'}
                                                        </button>
                                                    </div>
                                                    <p className="text-[11px] text-yellow-500/80 font-bold leading-relaxed bg-yellow-500/5 p-3 rounded-xl border border-yellow-500/10">
                                                        Send only {selectedToken?.symbol} via {selectedChain} network.
                                                    </p>
                                                </div>
                                            )}

                                            {bridgeStep === 'failed' && (
                                                <>
                                                    <div className="w-12 h-12 bg-red-500/10 rounded-full flex items-center justify-center mx-auto border border-red-500/20">
                                                        <AlertTriangle className="w-6 h-6 text-red-500" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h4 className="text-white font-bold text-[15px]">Something went wrong</h4>
                                                        <p className="text-red-400/80 text-[13px] leading-relaxed">The deposit process was interrupted. Please try again.</p>
                                                    </div>
                                                    <button
                                                        onClick={() => setBridgeStep('selection')}
                                                        className="w-full h-[44px] bg-red-600 hover:bg-red-500 text-white text-[13px] font-black rounded-xl transition-all shadow-lg shadow-red-900/20"
                                                    >
                                                        Try Again
                                                    </button>
                                                </>
                                            )}
                                        </div>

                                        {!['completed', 'failed', 'deposit'].includes(bridgeStep) && (
                                            <button
                                                onClick={() => setBridgeStep('selection')}
                                                className="w-full text-gray-600 text-[11px] font-black uppercase tracking-widest hover:text-white transition-colors"
                                            >
                                                Cancel Transaction
                                            </button>
                                        )}
                                    </div>
                                )}

                            </div>

                            {/* Move pUSD to Trading Wallet row (Legacy/Direct) */}
                            {showTransferRow && (!isFreshUser || hasCompletedOnboarding) && (
                                <div className="bg-[#0094FF]/8 border border-[#0094FF]/25 rounded-2xl p-5 space-y-4 shadow-sm transition-all hover:bg-[#0094FF]/10">

                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-[#0094FF]/20 flex items-center justify-center shrink-0 border border-[#0094FF]/30">
                                            <ArrowDownToLine className="w-4 h-4 text-[#0094FF]" />
                                        </div>
                                        <div className="text-[14px] font-bold text-white tracking-tight">
                                            Move pUSD to Trading Wallet
                                        </div>
                                    </div>
                                    <p className="text-[12px] text-gray-400 leading-relaxed opacity-90">
                                        Transfer pUSD from your connected wallet to your trading Safe. You'll need a small amount of MATIC in your connected wallet to pay gas.
                                    </p>
                                    <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                                        <div className="flex-1 flex items-center gap-3 bg-[#0d0e12] border border-white/10 rounded-xl px-4 focus-within:border-[#0094FF]/50 transition-colors h-[46px]">
                                            <span className="text-[15px] font-bold text-gray-500">$</span>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                inputMode="decimal"
                                                placeholder="0.00"
                                                value={transferAmount}
                                                onChange={(e) => setTransferAmount(e.target.value)}
                                                className="flex-1 bg-transparent outline-none text-[15px] font-bold text-white py-2 placeholder:text-gray-600 w-full"
                                                disabled={isTransferring}
                                            />
                                            <button
                                                onClick={setMax}
                                                disabled={!hasPusdToTransfer || isTransferring}
                                                className="text-[11px] font-black uppercase tracking-wider text-[#0094FF] hover:text-[#33a8ff] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                            >
                                                Max
                                            </button>
                                        </div>
                                        <button
                                            onClick={handleTransfer}
                                            disabled={!canTransfer}
                                            className="px-6 rounded-xl bg-[#0094FF] hover:bg-[#0080EA] disabled:bg-[#0094FF]/40 disabled:text-white/40 disabled:cursor-not-allowed text-white text-[14px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 sm:min-w-[120px] h-[46px] justify-center shadow-lg shadow-blue-900/20"
                                        >
                                            {isTransferring ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    Sending…
                                                </>
                                            ) : (
                                                'Deposit'
                                            )}
                                        </button>
                                    </div>
                                    <div className="text-[11px] text-gray-500 flex items-center gap-1.5 px-0.5">
                                        <div className="w-1 h-1 rounded-full bg-gray-600" />
                                        Available in connected wallet: <span className="text-gray-400 font-medium ml-0.5">${fmtUsd(eoaPusd?.formatted)} pUSD</span>
                                    </div>
                                    {!hasEnoughMatic && eoaPusdValue > 0 && (
                                        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[12px] leading-relaxed">
                                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                            <span>Your connected wallet has no MATIC for gas. Bridge a small amount of MATIC to Polygon to pay the transfer fee (~$0.001).</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Withdraw-from-hosted-wallet row */}
                            {showWithdrawRow && (!isFreshUser || hasCompletedOnboarding) && (
                                <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 space-y-4 shadow-sm transition-all hover:bg-white/[0.05]">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                                            <ArrowUpFromLine className="w-4 h-4 text-gray-300" />
                                        </div>
                                        <div className="text-[14px] font-bold text-white tracking-tight">
                                            Withdraw to Connected Wallet
                                        </div>
                                        <div className="ml-auto text-[10px] font-black uppercase tracking-[0.1em] text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded px-2 py-0.5 shadow-sm">
                                            Gasless
                                        </div>
                                    </div>
                                    <p className="text-[12px] text-gray-400 leading-relaxed opacity-90">
                                        Move funds from your trading Safe back to your connected wallet. Claim payouts are often in pUSD.
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => setWithdrawToken('pusd')}
                                            disabled={isWithdrawing}
                                            className={`h-7 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-all ${withdrawToken === 'pusd'
                                                ? 'bg-[#9333EA]/20 border-[#9333EA]/40 text-[#D8B4FE] shadow-[0_0_12px_rgba(147,51,234,0.1)]'
                                                : 'bg-white/5 border-white/10 text-gray-300 hover:text-white hover:bg-white/10'
                                                }`}
                                        >
                                            pUSD
                                        </button>
                                        <button
                                            onClick={() => setWithdrawToken('usdc')}
                                            disabled={isWithdrawing}
                                            className={`h-7 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider border transition-all ${withdrawToken === 'usdc'
                                                ? 'bg-[#16A34A]/20 border-[#16A34A]/40 text-[#86EFAC] shadow-[0_0_12px_rgba(22,163,74,0.1)]'
                                                : 'bg-white/5 border-white/10 text-gray-300 hover:text-white hover:bg-white/10'
                                                }`}
                                        >
                                            USDC.e
                                        </button>
                                    </div>
                                    <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                                        <div className="flex-1 flex items-center gap-3 bg-[#0d0e12] border border-white/10 rounded-xl px-4 focus-within:border-white/20 transition-colors h-[46px]">
                                            <span className="text-[15px] font-bold text-gray-500">$</span>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                inputMode="decimal"
                                                placeholder="0.00"
                                                value={withdrawAmount}
                                                onChange={(e) => setWithdrawAmount(e.target.value)}
                                                className="flex-1 bg-transparent outline-none text-[15px] font-bold text-white py-2 placeholder:text-gray-600 w-full"
                                                disabled={isWithdrawing}
                                            />
                                            <button
                                                onClick={setWithdrawMax}
                                                disabled={selectedSafeBalance <= 0.01 || isWithdrawing}
                                                className="text-[11px] font-black uppercase tracking-wider text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                            >
                                                Max
                                            </button>
                                        </div>
                                        <button
                                            onClick={handleWithdraw}
                                            disabled={!canWithdraw}
                                            className="px-6 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:bg-[#22C55E]/30 disabled:text-white/40 disabled:cursor-not-allowed text-white text-[14px] font-bold transition-all active:scale-[0.98] flex items-center gap-2 sm:min-w-[120px] h-[46px] justify-center shadow-lg shadow-green-900/20"
                                        >
                                            {isWithdrawing ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    {withdrawStatus ?? 'Sending…'}
                                                </>
                                            ) : (
                                                'Withdraw'
                                            )}
                                        </button>
                                    </div>
                                    <div className="text-[11px] text-gray-500 flex items-center gap-1.5 px-0.5">
                                        <div className="w-1 h-1 rounded-full bg-gray-600" />
                                        Available in trading wallet: <span className="text-gray-400 font-medium ml-0.5">${fmtUsd(selectedSafeFormatted)} {withdrawTokenLabel}</span>
                                    </div>
                                </div>
                            )}

                            {/* USDC.e → pUSD (V2 collateral) — Polymarket CollateralOnramp 1:1 wrap */}
                            {showTransferRow && eoaAddress && tradingAddress && (!isFreshUser || hasCompletedOnboarding) && (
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
                                        setTimeout(() => triggerReResolution().catch(() => { }), 2000);
                                    }}
                                />
                            )}

                            {/* USDC.e → pUSD (Connected wallet) — Polymarket CollateralOnramp 1:1 wrap */}
                            {eoaAddress && (!isFreshUser || hasCompletedOnboarding) && (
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
                            {(!isFreshUser || hasCompletedOnboarding) && (
                                <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
                                    <AlertTriangle className="w-4.5 h-4.5 text-amber-500 shrink-0 mt-0.5" />
                                    <div className="text-[12px] text-amber-200/80 leading-relaxed">
                                        <span className="font-bold text-amber-400 block mb-0.5">Asset Compatibility</span>
                                        Polymarket V2 trades settle in <span className="font-bold">pUSD</span> on Polygon. You can move pUSD directly, or convert USDC.e to pUSD with Polymarket's official collateral onramp above.
                                    </div>
                                </div>
                            )}

                            {/* Helpful links */}
                            {(!isFreshUser || hasCompletedOnboarding) && (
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
                            )}
                        </>
                    )}
                </div>

                <div className="px-8 pb-10 pt-6 border-t border-white/5 bg-[#16171c]/50">
                    <p className="text-[12px] text-gray-500 leading-relaxed italic">
                        Withdrawals from your Trading Wallet are <span className="text-gray-400 font-bold">gasless</span> — Polymarket's relayer pays the gas. Depositing pUSD to the trading wallet requires a small amount of MATIC in your connected wallet.
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
