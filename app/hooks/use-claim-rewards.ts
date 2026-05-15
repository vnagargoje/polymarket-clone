import { useCallback, useState } from 'react';
import { useAccount, useWriteContract, usePublicClient } from 'wagmi';
import { parseUnits, type Hex } from 'viem';
import { useStore } from '~/stores/useStore';
import { CTF, USDC_E, COLLATERAL_V2 } from '~/services/trading/signing';

const NEG_RISK_ADAPTER = '0xd91E80cF2E7be2e162c6513ceD06f1dD0dA35296' as const;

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

export function useClaimRewards() {
    const { address } = useAccount();
    const { trading } = useStore();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();
    const [isClaiming, setIsClaiming] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const claim = useCallback(
        async (
            positions: RedeemablePosition[],
            _options?: ClaimOptions,
        ): Promise<ClaimResult | null> => {
            if (!address || !publicClient) throw new Error('Wallet not connected');
            if (positions.length === 0) return null;

            if (trading.signatureType === 2 || trading.signatureType === 3) {
                throw new Error(
                    'Proxy wallet claim/withdraw is not executed in-app. Please claim your winnings on polymarket.com.',
                );
            }

            setIsClaiming(true);
            setError(null);

            try {
                const txHashes: `0x${string}`[] = [];

                const byCt = new Map<string, RedeemablePosition[]>();
                const byNeg = new Map<string, RedeemablePosition[]>();
                for (const p of positions) {
                    const key = p.conditionId.toLowerCase();
                    const bucket = p.negativeRisk ? byNeg : byCt;
                    if (!bucket.has(key)) bucket.set(key, []);
                    bucket.get(key)!.push(p);
                }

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
                    txHashes.push(hash);
                }

                return {
                    txHashes,
                    withdrawTxHashes: [],
                    detectedPayout: {
                        pusd: '0',
                        usdce: '0',
                    },
                    autoWithdrawError: undefined,
                };
            } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : String(e);
                setError(msg);
                throw e;
            } finally {
                setIsClaiming(false);
            }
        },
        [address, publicClient, trading.signatureType, writeContractAsync],
    );

    return { claim, isClaiming, error };
}
