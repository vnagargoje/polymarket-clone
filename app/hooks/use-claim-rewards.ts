import { useCallback, useState } from 'react';
import { useAccount, useWriteContract, usePublicClient } from 'wagmi';
import { encodeFunctionData, parseUnits, type Address, type Hex } from 'viem';
import { useStore } from '~/stores/useStore';
import { CTF, USDC_E } from '~/services/trading/signing';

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
 * Polymarket proxy wallet (browser-wallet Safe variant) call interface.
 * Only the proxy owner (the user's EOA) can invoke this.
 *
 *   typeCode: 0 = CALL, 1 = DELEGATECALL
 */
const POLY_PROXY_ABI = [
    {
        name: 'proxy',
        type: 'function',
        stateMutability: 'payable',
        inputs: [
            {
                name: 'calls',
                type: 'tuple[]',
                components: [
                    { name: 'typeCode', type: 'uint256' },
                    { name: 'to', type: 'address' },
                    { name: 'value', type: 'uint256' },
                    { name: 'data', type: 'bytes' },
                ],
            },
        ],
        outputs: [{ name: '', type: 'bytes[]' }],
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

type ProxyCall = {
    typeCode: bigint;
    to: Address;
    value: bigint;
    data: Hex;
};

/**
 * Build a single `proxy([...calls])` invocation that redeems all the user's
 * winning shares across every given conditionId. Positions are grouped by
 * (adapter, conditionId) so that each conditionId is claimed exactly once.
 */
function buildRedeemCalls(positions: RedeemablePosition[]): ProxyCall[] {
    const byCtCondition = new Map<string, RedeemablePosition[]>();
    const byNegCondition = new Map<string, RedeemablePosition[]>();

    for (const p of positions) {
        const key = p.conditionId.toLowerCase();
        const bucket = p.negativeRisk ? byNegCondition : byCtCondition;
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key)!.push(p);
    }

    const calls: ProxyCall[] = [];

    // Regular markets → ConditionalTokens.redeemPositions
    for (const [conditionId] of byCtCondition) {
        // Binary market: always redeem both index sets ([1, 2]). CT will just
        // pay out the winning side; losing shares return 0.
        const indexSets = [1n, 2n];
        const data = encodeFunctionData({
            abi: CT_ABI,
            functionName: 'redeemPositions',
            args: [USDC_E, '0x' + '0'.repeat(64) as Hex, conditionId as Hex, indexSets],
        });
        calls.push({ typeCode: 0n, to: CTF, value: 0n, data });
    }

    // Neg-risk markets → NegRiskAdapter.redeemPositions(conditionId, amounts[])
    for (const [conditionId, group] of byNegCondition) {
        // Size is in shares (6 decimals, same as USDC). Use the actual share
        // count per outcome so the adapter pulls exactly what the user owns.
        const maxOutcome = Math.max(...group.map((p) => p.outcomeIndex)) + 1;
        const amounts = new Array<bigint>(Math.max(maxOutcome, 2)).fill(0n);
        for (const p of group) {
            amounts[p.outcomeIndex] = parseUnits(String(p.size), 6);
        }
        const data = encodeFunctionData({
            abi: NEG_RISK_ABI,
            functionName: 'redeemPositions',
            args: [conditionId as Hex, amounts],
        });
        calls.push({ typeCode: 0n, to: NEG_RISK_ADAPTER, value: 0n, data });
    }

    return calls;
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
    const publicClient = usePublicClient();
    const [isClaiming, setIsClaiming] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const claim = useCallback(
        async (positions: RedeemablePosition[]): Promise<`0x${string}` | null> => {
            if (!address || !publicClient) throw new Error('Wallet not connected');
            if (positions.length === 0) return null;

            setIsClaiming(true);
            setError(null);
            try {
                const calls = buildRedeemCalls(positions);
                if (calls.length === 0) return null;

                // Proxy path: one tx wraps all redemptions.
                if (trading.signatureType === 2 && trading.proxyAddress) {
                    const hash = await writeContractAsync({
                        address: trading.proxyAddress as Address,
                        abi: POLY_PROXY_ABI,
                        functionName: 'proxy',
                        args: [calls],
                    });
                    await publicClient.waitForTransactionReceipt({ hash });
                    return hash;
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
                    const hash = await writeContractAsync({
                        address: CTF,
                        abi: CT_ABI,
                        functionName: 'redeemPositions',
                        args: [
                            USDC_E,
                            ('0x' + '0'.repeat(64)) as Hex,
                            conditionId as Hex,
                            [1n, 2n],
                        ],
                    });
                    await publicClient.waitForTransactionReceipt({ hash });
                    lastHash = hash;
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
                }
                return lastHash;
            } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : String(e);
                setError(msg);
                throw e;
            } finally {
                setIsClaiming(false);
            }
        },
        [address, publicClient, trading.proxyAddress, trading.signatureType, writeContractAsync],
    );

    return { claim, isClaiming, error };
}
