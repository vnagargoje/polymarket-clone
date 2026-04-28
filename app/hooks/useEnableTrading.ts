import { useState, useCallback, useEffect } from 'react';
import { useAccount, useSignTypedData, useWriteContract, usePublicClient } from 'wagmi';
import { maxUint256, type Address } from 'viem';
import axios from 'axios';
import { useStore } from '../stores/useStore';
import {
    CLOB_DOMAIN,
    CLOB_TYPES,
    CLOB_API_URL,
} from '../utils/clobAuth';
import {
    CTF_EXCHANGE,
    NEG_RISK_CTF_EXCHANGE,
    USDC_E,
    CTF,
} from '../services/trading/signing';

type ApprovalKind =
    | 'usdc-ctf'
    | 'usdc-neg-risk-ctf'
    | 'ctf-ctf'
    | 'ctf-neg-risk-ctf';

const APPROVAL_SEQUENCE: ApprovalKind[] = [
    'usdc-ctf',
    'usdc-neg-risk-ctf',
    'ctf-ctf',
    'ctf-neg-risk-ctf',
];

interface SafeTxPayload {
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

interface PreparedApproval {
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
}

interface DeploySafeResponse {
    success: boolean;
    safeAddress?: Address;
    status?: 'existing' | 'deployed';
    error?: string;
}

function makeIdempotencyKey(kind: string) {
    return `${Date.now()}-${kind}-${Math.random().toString(36).slice(2, 10)}`;
}

async function relayerPrepareApproval(
    userAddress: Address,
    safeAddress: Address,
    kind: ApprovalKind,
    idempotencyKey: string,
): Promise<PreparedApproval> {
    const res = await fetch('/api/relayer/exec-approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            userAddress,
            safeAddress,
            kind,
            idempotencyKey,
        }),
    });

    const data = await res.json();
    if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Relayer prepare failed (${kind})`);
    }
    return {
        safeTx: data.safeTx as SafeTxPayload,
        typedData: data.typedData,
    };
}

async function relayerSubmitApproval(
    userAddress: Address,
    safeAddress: Address,
    kind: ApprovalKind,
    safeTx: SafeTxPayload,
    signature: `0x${string}`,
    idempotencyKey: string,
) {
    const res = await fetch('/api/relayer/exec-approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            userAddress,
            safeAddress,
            kind,
            safeTx,
            signature,
            idempotencyKey,
        }),
    });

    const data = await res.json();
    if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Relayer submit failed (${kind})`);
    }
    return data;
}

async function relayerDeploySafe(userAddress: Address): Promise<Address> {
    const idempotencyKey = makeIdempotencyKey('deploy-safe');
    const res = await fetch('/api/relayer/deploy-safe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userAddress, idempotencyKey }),
    });

    const data = (await res.json()) as DeploySafeResponse;
    if (!res.ok || !data?.success || !data.safeAddress) {
        throw new Error(data?.error || 'Relayer failed to deploy Safe');
    }
    return data.safeAddress;
}

// ─── Minimal ABIs for allowance checks + approvals ──────────────────────────
const ERC20_ABI = [
    {
        name: 'approve', type: 'function', stateMutability: 'nonpayable',
        inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        name: 'allowance', type: 'function', stateMutability: 'view',
        inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
] as const;

const ERC1155_ABI = [
    {
        name: 'setApprovalForAll', type: 'function', stateMutability: 'nonpayable',
        inputs: [{ name: 'operator', type: 'address' }, { name: 'approved', type: 'bool' }],
        outputs: [],
    },
    {
        name: 'isApprovedForAll', type: 'function', stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }, { name: 'operator', type: 'address' }],
        outputs: [{ name: '', type: 'bool' }],
    },
] as const;

// EIP-712 auth message string (must match Polymarket server exactly)
const CLOB_AUTH_MESSAGE = 'This message attests that I control the given wallet';

/**
 * Build EIP-712 L1 auth headers used by /auth/derive-api-key and /auth/api-key.
 * Requires a fresh user signature over the ClobAuth typed data.
 */
async function signClobAuth(
    address: Address,
    chainId: number,
    signTypedDataAsync: ReturnType<typeof useSignTypedData>['signTypedDataAsync'],
): Promise<{ headers: Record<string, string> }> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = 0; // Polymarket uses nonce 0 for API key creation/derivation

    const signature = await signTypedDataAsync({
        domain: { ...CLOB_DOMAIN, chainId },
        types: CLOB_TYPES,
        primaryType: 'ClobAuth',
        message: {
            address,
            timestamp,
            nonce: BigInt(nonce),
            message: CLOB_AUTH_MESSAGE,
        },
    });

    return {
        headers: {
            POLY_ADDRESS: address,
            POLY_SIGNATURE: signature,
            POLY_TIMESTAMP: timestamp,
            POLY_NONCE: nonce.toString(),
        },
    };
}

export function useEnableTrading() {
    const { address, chain } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();
    const { setTradingState } = useStore();
    const [isLoading, setIsLoading] = useState(false);

    const clearTradingSetup = useCallback(() => {
        setTradingState('isApiEnabled', false);
        setTradingState('isTokensApproved', false);
        setTradingState('apiKeys', null);
    }, [setTradingState]);

    /**
     * Resolve the effective Polymarket trading wallet.
     * We require a Polymarket browser-wallet Safe (sigType=2) for onboarding.
     * If no proxy exists yet, the user must complete polymarket.com onboarding
     * first, then retry from this app.
     */
    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;
        try {
            const response = await axios.get(`${CLOB_API_URL}/data/proxy?address=${address}`);
            const proxy: string | undefined = response.data?.proxy;
            if (proxy && /^0x[0-9a-fA-F]{40}$/.test(proxy)) {
                setTradingState('proxyAddress', proxy);
                setTradingState('signatureType', 2);
                setTradingState('isProxyDeployed', true);
                return proxy;
            }
        } catch {
            // 404 is expected for fresh wallets.
        }

        // No Polymarket proxy yet: keep trading disabled until onboarding.
        setTradingState('proxyAddress', address);
        setTradingState('signatureType', 0);
        setTradingState('isProxyDeployed', false);
        clearTradingSetup();
        return null;
    }, [address, clearTradingSetup, setTradingState]);

    useEffect(() => {
        if (address) {
            checkProxyAddress();
        }
    }, [address, checkProxyAddress]);

    /**
     * Kept for modal compat: re-detect the effective funder wallet.
     * Polymarket Safe proxies are provisioned via polymarket.com onboarding,
     * so there is nothing to deploy from this app.
     */
    const deployProxy = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            const proxy = await checkProxyAddress();
            if (proxy) {
                return;
            }

            // Option C fallback: create a new Safe using our relayer.
            const deployedSafe = await relayerDeploySafe(address as Address);
            setTradingState('proxyAddress', deployedSafe);
            setTradingState('signatureType', 2);
            setTradingState('isProxyDeployed', true);
        } finally {
            setIsLoading(false);
        }
    }, [address, checkProxyAddress, setTradingState]);

    /**
     * Fetch existing CLOB API credentials (GET /auth/derive-api-key) — the
     * typical path for returning users. Falls back to POST /auth/api-key to
     * create a new key pair if none exists. Only flips isApiEnabled after the
     * server confirms credentials.
     */
    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
        if (useStore.getState().trading.signatureType !== 2 || !useStore.getState().trading.isProxyDeployed) {
            throw new Error('Polymarket proxy required. Complete onboarding on polymarket.com first.');
        }
        setIsLoading(true);
        try {
            const chainId = chain?.id || 137;
            const { headers } = await signClobAuth(
                address as Address,
                chainId,
                signTypedDataAsync,
            );

            let keys: { apiKey: string; secret: string; passphrase: string } | null = null;

            // 1. Try to fetch existing credentials first.
            try {
                const res = await axios.get(`${CLOB_API_URL}/auth/derive-api-key`, { headers });
                if (res.data?.apiKey && res.data?.secret && res.data?.passphrase) {
                    keys = {
                        apiKey: res.data.apiKey,
                        secret: res.data.secret,
                        passphrase: res.data.passphrase,
                    };
                }
            } catch {
                // No existing key — will create below.
            }

            // 2. Fallback: create a new credential set.
            if (!keys) {
                const res = await axios.post(`${CLOB_API_URL}/auth/api-key`, {}, { headers });
                if (res.data?.apiKey && res.data?.secret && res.data?.passphrase) {
                    keys = {
                        apiKey: res.data.apiKey,
                        secret: res.data.secret,
                        passphrase: res.data.passphrase,
                    };
                }
            }

            if (!keys) {
                throw new Error('CLOB did not return API credentials');
            }

            setTradingState('apiKeys', keys);
            setTradingState('isApiEnabled', true);
        } catch (error) {
            console.error('[enable-trading] deriveApiKeys failed:', error);
            throw error;
        } finally {
            setIsLoading(false);
        }
    }, [address, chain, signTypedDataAsync, setTradingState]);

    /**
     * Grant the four allowances required by Polymarket CLOB:
     *   1. USDC.approve(CTF_EXCHANGE, MAX)
     *   2. USDC.approve(NEG_RISK_CTF_EXCHANGE, MAX)
     *   3. CTF.setApprovalForAll(CTF_EXCHANGE, true)
     *   4. CTF.setApprovalForAll(NEG_RISK_CTF_EXCHANGE, true)
     *
     * - sigType 2: uses relayer + Safe typed-data signatures (gasless for user)
     * - sigType 0: direct on-chain wallet transactions
     */
    const approveTokens = useCallback(async () => {
        if (!address || !publicClient) return;
        setIsLoading(true);
        try {
            const trading = useStore.getState().trading;
            const owner = (
                trading.signatureType === 2 && trading.proxyAddress
                    ? trading.proxyAddress
                    : address
            ) as Address;
            const THRESHOLD = maxUint256 / 2n; // treat any huge existing allowance as "approved"

            // Read current state in parallel.
            const [usdcAllowCtf, usdcAllowNeg, ctfApprCtf, ctfApprNeg] = await Promise.all([
                publicClient.readContract({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, CTF_EXCHANGE],
                }) as Promise<bigint>,
                publicClient.readContract({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, NEG_RISK_CTF_EXCHANGE],
                }) as Promise<bigint>,
                publicClient.readContract({
                    address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                    args: [owner, CTF_EXCHANGE],
                }) as Promise<boolean>,
                publicClient.readContract({
                    address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                    args: [owner, NEG_RISK_CTF_EXCHANGE],
                }) as Promise<boolean>,
            ]);

            const txFns: Array<() => Promise<`0x${string}`>> = [];
            const missingKinds: ApprovalKind[] = [];
            const isSafePath = trading.signatureType === 2;

            if (usdcAllowCtf < THRESHOLD) {
                missingKinds.push('usdc-ctf');
                if (!isSafePath) {
                    txFns.push(() => writeContractAsync({
                        address: USDC_E, abi: ERC20_ABI, functionName: 'approve',
                        args: [CTF_EXCHANGE, maxUint256],
                    }));
                }
            }
            if (usdcAllowNeg < THRESHOLD) {
                missingKinds.push('usdc-neg-risk-ctf');
                if (!isSafePath) {
                    txFns.push(() => writeContractAsync({
                        address: USDC_E, abi: ERC20_ABI, functionName: 'approve',
                        args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
                    }));
                }
            }
            if (!ctfApprCtf) {
                missingKinds.push('ctf-ctf');
                if (!isSafePath) {
                    txFns.push(() => writeContractAsync({
                        address: CTF, abi: ERC1155_ABI, functionName: 'setApprovalForAll',
                        args: [CTF_EXCHANGE, true],
                    }));
                }
            }
            if (!ctfApprNeg) {
                missingKinds.push('ctf-neg-risk-ctf');
                if (!isSafePath) {
                    txFns.push(() => writeContractAsync({
                        address: CTF, abi: ERC1155_ABI, functionName: 'setApprovalForAll',
                        args: [NEG_RISK_CTF_EXCHANGE, true],
                    }));
                }
            }

            if (missingKinds.length === 0) {
                setTradingState('isTokensApproved', true);
                return;
            }

            if (trading.signatureType === 2) {
                for (const kind of APPROVAL_SEQUENCE) {
                    if (!missingKinds.includes(kind)) continue;

                    const idempotencyKey = makeIdempotencyKey(kind);
                    const prepared = await relayerPrepareApproval(
                        address as Address,
                        owner,
                        kind,
                        idempotencyKey,
                    );

                    const safeTx = prepared.safeTx;

                    const signature = await signTypedDataAsync({
                        domain: prepared.typedData.domain,
                        types: prepared.typedData.types,
                        primaryType: 'SafeTx',
                        message: {
                            ...safeTx,
                            value: BigInt(safeTx.value),
                            safeTxGas: BigInt(safeTx.safeTxGas),
                            baseGas: BigInt(safeTx.baseGas),
                            gasPrice: BigInt(safeTx.gasPrice),
                            nonce: BigInt(safeTx.nonce),
                        },
                    });

                    await relayerSubmitApproval(
                        address as Address,
                        owner,
                        kind,
                        safeTx,
                        signature,
                        idempotencyKey,
                    );
                }
                setTradingState('isTokensApproved', true);
                return;
            }

            // Submit sequentially so the wallet prompts one-by-one instead of
            // batching multiple confirmations (wagmi-level UX).
            for (const fn of txFns) {
                const hash = await fn();
                await publicClient.waitForTransactionReceipt({ hash });
            }

            setTradingState('isTokensApproved', true);
        } catch (error) {
            console.error('[enable-trading] approveTokens failed:', error);
            throw error;
        } finally {
            setIsLoading(false);
        }
    }, [address, publicClient, writeContractAsync, setTradingState]);

    return {
        isLoading,
        deployProxy,
        deriveApiKeys,
        approveTokens,
        checkProxyAddress,
    };
}



