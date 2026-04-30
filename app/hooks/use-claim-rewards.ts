import { useCallback, useState } from 'react';
import { useAccount, useWriteContract, usePublicClient, useSignTypedData } from 'wagmi';
import { decodeEventLog, encodeFunctionData, parseAbiItem, parseUnits, type Address, type Hex } from 'viem';
import { useStore } from '~/stores/useStore';
import { CTF, USDC_E, COLLATERAL_V2 } from '~/services/trading/signing';

/**
 * Polymarket NegRisk adapter on Polygon (for neg-risk / multi-outcome markets).
 * Regular (binary) markets redeem via ConditionalTokens (CTF).
 */
const NEG_RISK_ADAPTER = '0xd91E80cF2E7be2e162c6513ceD06f1dD0dA35296' as Address;

// ConditionalTokens.redeemPositions(collateralToken, parentCollectionId, conditionId, indexSets)
const CT_ABI = [
    {
        name: 'redeemPositions',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'collateralToken', type: 'address' },
            { name: 'parentCollectionId', type: 'bytes32' },
            { name: 'conditionId', type: 'bytes32' },
            { name: 'indexSets', type: 'uint256[]' },
        ],
        outputs: [],
    },
] as const;

// NegRiskAdapter.redeemPositions(conditionId, amounts[])
const NEG_RISK_ABI = [
    {
        name: 'redeemPositions',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'conditionId', type: 'bytes32' },
            { name: 'amounts', type: 'uint256[]' },
        ],
        outputs: [],
    },
] as const;

/**
 * A redeemable position from data-api `/positions?redeemable=true`.
 *
 * - `conditionId`   : bytes32 identifying the resolved condition.
 * - `outcomeIndex`  : 0 or 1 for binary markets (which outcome the shares are).
 * - `size`          : share count (6-decimal USDC units after scaling).
 * - `negativeRisk`  : true for neg-risk markets (different redemption path).
 */
export interface RedeemablePosition {
    conditionId: string;
    outcomeIndex: number;
    size: number;
    negativeRisk?: boolean;
}

export interface ClaimResult {
    txHashes: `0x${string}`[];
    withdrawTxHashes: `0x${string}`[];
    detectedPayout: {
        pusd: string;
        usdce: string;
    };
    autoWithdrawError?: string;
}

interface ClaimOptions {
    autoWithdrawToEoa?: boolean;
}

type SafeTxPayload = {
    to: Address;
    value: string;
    data: Hex;
    operation: number;
    safeTxGas: string;
    baseGas: string;
    gasPrice: string;
    gasToken: Address;
    refundReceiver: Address;
    nonce: string;
};

type PreparedWithdraw = {
    safeTx: SafeTxPayload;
    typedData: {
        domain: {
            chainId: number;
            verifyingContract: Address;
        };
        types: {
            SafeTx: Array<{ name: string; type: string }>;
        };
    };
};

type PreparedClaim = {
    safeTx: SafeTxPayload;
    typedData: {
        domain: {
            chainId: number;
            verifyingContract: Address;
        };
        types: {
            SafeTx: Array<{ name: string; type: string }>;
        };
    };
};

type ClaimPayload =
    | { kind: 'ct'; collateralToken: Address; conditionId: Hex }
    | { kind: 'neg-risk'; conditionId: Hex; amounts: string[] };

const ERC20_READ_ABI = [
    {
        name: 'balanceOf',
        type: 'function',
        stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
] as const;

const ERC20_TRANSFER_EVENT = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');

function makeIdempotencyKey(prefix: string) {
    return `${Date.now()}-${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function detectClaimPayoutFromReceipts(params: {
    publicClient: NonNullable<ReturnType<typeof usePublicClient>>;
    txHashes: `0x${string}`[];
    safeAddress: Address;
}): Promise<{ pusd: bigint; usdce: bigint }> {
    const safeLc = params.safeAddress.toLowerCase();
    let pusd = 0n;
    let usdce = 0n;

    for (const hash of params.txHashes) {
        const receipt = await params.publicClient.getTransactionReceipt({ hash });
        for (const log of receipt.logs) {
            const token = log.address.toLowerCase();
            if (token !== COLLATERAL_V2.toLowerCase() && token !== USDC_E.toLowerCase()) continue;
            try {
                const decoded = decodeEventLog({
                    abi: [ERC20_TRANSFER_EVENT],
                    data: log.data,
                    topics: log.topics,
                });
                if (decoded.eventName !== 'Transfer') continue;
                const to = String((decoded.args as any).to || '').toLowerCase();
                const value = BigInt((decoded.args as any).value || 0n);
                if (to !== safeLc || value <= 0n) continue;
                if (token === COLLATERAL_V2.toLowerCase()) pusd += value;
                if (token === USDC_E.toLowerCase()) usdce += value;
            } catch {
                // Ignore non-Transfer logs and decode misses.
            }
        }
    }

    return { pusd, usdce };
}

async function relayerPrepareClaim(
    userAddress: Address,
    safeAddress: Address,
    claimPayload: ClaimPayload,
    idempotencyKey: string,
): Promise<PreparedClaim> {
    const res = await fetch('/api/relayer/exec-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userAddress, safeAddress, claimPayload, idempotencyKey }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Relayer prepare claim failed');
    }
    return { safeTx: data.safeTx as SafeTxPayload, typedData: data.typedData };
}

async function relayerSubmitClaim(
    userAddress: Address,
    safeAddress: Address,
    safeTx: SafeTxPayload,
    signature: `0x${string}`,
    idempotencyKey: string,
): Promise<`0x${string}`> {
    const res = await fetch('/api/relayer/exec-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userAddress, safeAddress, safeTx, signature, idempotencyKey }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.txHash) {
        throw new Error(data?.error || 'Relayer submit claim failed');
    }
    return data.txHash as `0x${string}`;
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
        throw new Error(data?.error || 'Relayer prepare withdraw failed');
    }
    return { safeTx: data.safeTx as SafeTxPayload, typedData: data.typedData };
}

async function relayerSubmitWithdraw(params: {
    userAddress: Address;
    safeAddress: Address;
    token: Address;
    recipient: Address;
    amount: string;
    safeTx: SafeTxPayload;
    signature: `0x${string}`;
    idempotencyKey: string;
}): Promise<`0x${string}`> {
    const res = await fetch('/api/relayer/exec-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.txHash) {
        throw new Error(data?.error || 'Relayer submit withdraw failed');
    }
    return data.txHash as `0x${string}`;
}

/**
 * Hook to redeem the user's winning shares from resolved markets.
 *
 * Flow:
 *  - sigType=2 (Polymarket Safe proxy): wraps all redeemPositions calls into a
 *    single `proxy([...calls])` tx submitted from the owner EOA.
 *  - sigType=0 (direct EOA): fires redeemPositions calls sequentially from the
 *    EOA.
 *
 * Returns { claim, isClaiming, error }.
 */
export function useClaimRewards() {
    const { address } = useAccount();
    const { trading } = useStore();
    const { writeContractAsync } = useWriteContract();
    const { signTypedDataAsync } = useSignTypedData();
    const publicClient = usePublicClient();
    const [isClaiming, setIsClaiming] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const claim = useCallback(
        async (
            positions: RedeemablePosition[],
            options?: ClaimOptions,
        ): Promise<ClaimResult | null> => {
            if (!address || !publicClient) throw new Error('Wallet not connected');
            if (positions.length === 0) return null;

            setIsClaiming(true);
            setError(null);
            try {
                const txHashes: `0x${string}`[] = [];
                const withdrawTxHashes: `0x${string}`[] = [];
                let detectedPayoutPusd = 0n;
                let detectedPayoutUsdce = 0n;
                let autoWithdrawError: string | undefined;

                // Safe path: execute each redemption through relayer-sponsored
                // Safe execTransaction with user-signed SafeTx typed data.
                if (trading.signatureType === 2 && trading.proxyAddress) {
                    const safeAddress = trading.proxyAddress as Address;
                    const prePusd = (await publicClient.readContract({
                        address: COLLATERAL_V2,
                        abi: ERC20_READ_ABI,
                        functionName: 'balanceOf',
                        args: [safeAddress],
                    })) as bigint;
                    const preUsdce = (await publicClient.readContract({
                        address: USDC_E,
                        abi: ERC20_READ_ABI,
                        functionName: 'balanceOf',
                        args: [safeAddress],
                    })) as bigint;

                    const byCt = new Map<string, RedeemablePosition[]>();
                    const byNeg = new Map<string, RedeemablePosition[]>();
                    for (const p of positions) {
                        const key = p.conditionId.toLowerCase();
                        const bucket = p.negativeRisk ? byNeg : byCt;
                        if (!bucket.has(key)) bucket.set(key, []);
                        bucket.get(key)!.push(p);
                    }

                    let lastHash: `0x${string}` | null = null;

                    for (const [conditionId] of byCt) {
                        let claimed = false;
                        let lastErr: unknown = null;
                        for (const collateral of [COLLATERAL_V2, USDC_E] as const) {
                            try {
                                const idempotencyKey = makeIdempotencyKey('claim-ct');
                                const prepared = await relayerPrepareClaim(
                                    address,
                                    safeAddress,
                                    {
                                        kind: 'ct',
                                        collateralToken: collateral,
                                        conditionId: conditionId as Hex,
                                    },
                                    idempotencyKey,
                                );
                                const signature = await signTypedDataAsync({
                                    domain: prepared.typedData.domain,
                                    types: prepared.typedData.types,
                                    primaryType: 'SafeTx',
                                    message: prepared.safeTx,
                                });
                                lastHash = await relayerSubmitClaim(
                                    address,
                                    safeAddress,
                                    prepared.safeTx,
                                    signature,
                                    idempotencyKey,
                                );
                                txHashes.push(lastHash);
                                claimed = true;
                                break;
                            } catch (err) {
                                lastErr = err;
                            }
                        }
                        if (!claimed) {
                            throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
                        }
                    }

                    for (const [conditionId, group] of byNeg) {
                        const maxOutcome = Math.max(...group.map((p) => p.outcomeIndex)) + 1;
                        const amounts = new Array<bigint>(Math.max(maxOutcome, 2)).fill(0n);
                        for (const p of group) {
                            amounts[p.outcomeIndex] = parseUnits(String(p.size), 6);
                        }

                        const idempotencyKey = makeIdempotencyKey('claim-neg');
                        const prepared = await relayerPrepareClaim(
                            address,
                            safeAddress,
                            {
                                kind: 'neg-risk',
                                conditionId: conditionId as Hex,
                                amounts: amounts.map((a) => a.toString()),
                            },
                            idempotencyKey,
                        );
                        const signature = await signTypedDataAsync({
                            domain: prepared.typedData.domain,
                            types: prepared.typedData.types,
                            primaryType: 'SafeTx',
                            message: prepared.safeTx,
                        });
                        lastHash = await relayerSubmitClaim(
                            address,
                            safeAddress,
                            prepared.safeTx,
                            signature,
                            idempotencyKey,
                        );
                        txHashes.push(lastHash);
                    }

                    if (options?.autoWithdrawToEoa) {
                        // Preferred signal: parse confirmed claim receipts for
                        // ERC20 Transfer events into the Safe.
                        const fromReceipts = await detectClaimPayoutFromReceipts({
                            publicClient,
                            txHashes,
                            safeAddress,
                        });

                        // Some RPC nodes can lag immediately after a confirmed tx.
                        // Poll a few times so we don't miss real payouts and skip
                        // auto-withdraw due to a transient stale read.
                        let postPusd = prePusd;
                        let postUsdce = preUsdce;
                        for (let i = 0; i < 5; i++) {
                            postPusd = (await publicClient.readContract({
                                address: COLLATERAL_V2,
                                abi: ERC20_READ_ABI,
                                functionName: 'balanceOf',
                                args: [safeAddress],
                            })) as bigint;
                            postUsdce = (await publicClient.readContract({
                                address: USDC_E,
                                abi: ERC20_READ_ABI,
                                functionName: 'balanceOf',
                                args: [safeAddress],
                            })) as bigint;
                            if (postPusd > prePusd || postUsdce > preUsdce) break;
                            await delay(1500);
                        }

                        const fromBalancesPusd = postPusd > prePusd ? postPusd - prePusd : 0n;
                        const fromBalancesUsdce = postUsdce > preUsdce ? postUsdce - preUsdce : 0n;

                        // Use receipt-derived amounts when present; otherwise
                        // fall back to balance-delta detection.
                        detectedPayoutPusd = fromReceipts.pusd > 0n ? fromReceipts.pusd : fromBalancesPusd;
                        detectedPayoutUsdce = fromReceipts.usdce > 0n ? fromReceipts.usdce : fromBalancesUsdce;

                        const deltas: Array<{ token: Address; amount: bigint }> = [];
                        if (detectedPayoutPusd > 0n) {
                            deltas.push({ token: COLLATERAL_V2, amount: detectedPayoutPusd });
                        }
                        if (detectedPayoutUsdce > 0n) {
                            deltas.push({ token: USDC_E, amount: detectedPayoutUsdce });
                        }

                        for (const delta of deltas) {
                            try {
                                const idempotencyKey = makeIdempotencyKey('claim-withdraw');
                                const prepared = await relayerPrepareWithdraw({
                                    userAddress: address,
                                    safeAddress,
                                    token: delta.token,
                                    recipient: address,
                                    amount: delta.amount.toString(),
                                    idempotencyKey,
                                });
                                const signature = await signTypedDataAsync({
                                    domain: prepared.typedData.domain,
                                    types: prepared.typedData.types,
                                    primaryType: 'SafeTx',
                                    message: prepared.safeTx,
                                });
                                const withdrawHash = await relayerSubmitWithdraw({
                                    userAddress: address,
                                    safeAddress,
                                    token: delta.token,
                                    recipient: address,
                                    amount: delta.amount.toString(),
                                    safeTx: prepared.safeTx,
                                    signature,
                                    idempotencyKey,
                                });
                                withdrawTxHashes.push(withdrawHash);
                            } catch (err: unknown) {
                                const msg = err instanceof Error ? err.message : String(err);
                                autoWithdrawError = autoWithdrawError
                                    ? `${autoWithdrawError}; ${msg}`
                                    : msg;
                            }
                        }
                    }

                    return {
                        txHashes,
                        withdrawTxHashes,
                        detectedPayout: {
                            pusd: detectedPayoutPusd.toString(),
                            usdce: detectedPayoutUsdce.toString(),
                        },
                        autoWithdrawError,
                    };
                }

                // Direct EOA path: submit each redemption as its own tx,
                // grouped by conditionId.
                const byCt = new Map<string, RedeemablePosition[]>();
                const byNeg = new Map<string, RedeemablePosition[]>();
                for (const p of positions) {
                    const key = p.conditionId.toLowerCase();
                    const bucket = p.negativeRisk ? byNeg : byCt;
                    if (!bucket.has(key)) bucket.set(key, []);
                    bucket.get(key)!.push(p);
                }

                let lastHash: `0x${string}` | null = null;
                for (const [conditionId] of byCt) {
                    let claimed = false;
                    let lastErr: unknown = null;
                    for (const collateral of [COLLATERAL_V2, USDC_E] as const) {
                        try {
                            const hash = await writeContractAsync({
                                address: CTF,
                                abi: CT_ABI,
                                functionName: 'redeemPositions',
                                args: [
                                    collateral,
                                    ('0x' + '0'.repeat(64)) as Hex,
                                    conditionId as Hex,
                                    [1n, 2n],
                                ],
                            });
                            await publicClient.waitForTransactionReceipt({ hash });
                            lastHash = hash;
                            txHashes.push(hash);
                            claimed = true;
                            break;
                        } catch (err) {
                            lastErr = err;
                        }
                    }
                    if (!claimed) {
                        throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
                    }
                }
                for (const [conditionId, group] of byNeg) {
                    const maxOutcome = Math.max(...group.map((p) => p.outcomeIndex)) + 1;
                    const amounts = new Array<bigint>(Math.max(maxOutcome, 2)).fill(0n);
                    for (const p of group) {
                        amounts[p.outcomeIndex] = parseUnits(String(p.size), 6);
                    }
                    const hash = await writeContractAsync({
                        address: NEG_RISK_ADAPTER,
                        abi: NEG_RISK_ABI,
                        functionName: 'redeemPositions',
                        args: [conditionId as Hex, amounts],
                    });
                    await publicClient.waitForTransactionReceipt({ hash });
                    lastHash = hash;
                    txHashes.push(hash);
                }
                return {
                    txHashes,
                    withdrawTxHashes,
                    detectedPayout: {
                        pusd: '0',
                        usdce: '0',
                    },
                    autoWithdrawError,
                };
            } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : String(e);
                setError(msg);
                throw e;
            } finally {
                setIsClaiming(false);
            }
        },
        [
            address,
            publicClient,
            signTypedDataAsync,
            trading.proxyAddress,
            trading.signatureType,
            writeContractAsync,
        ],
    );

    return { claim, isClaiming, error };
}
