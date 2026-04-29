import { useState, useCallback, useEffect } from 'react';
import { useAccount, useSignTypedData, useWriteContract, usePublicClient } from 'wagmi';
import { maxUint256, type Address } from 'viem';
import axios from 'axios';
import { useStore } from '../stores/useStore';
import {
    CLOB_DOMAIN,
    CLOB_TYPES,
    CLOB_API_URL,
    POLY_PROXY_FACTORY,
    POLY_PROXY_FACTORY_DOMAIN,
} from '../utils/clobAuth';

// Polymarket's verified Safe Proxy Factory on Polygon mainnet. Exposes
// `computeProxyAddress(address user)` (deterministic CREATE2 prediction the
// CLOB also uses to validate sigType=2 orders) and `createProxy(...)` which
// the relayer calls to actually deploy the user's Safe.
const POLY_PROXY_FACTORY_ABI = [
    {
        name: 'computeProxyAddress',
        type: 'function',
        stateMutability: 'view',
        inputs: [{ name: 'user', type: 'address' }],
        outputs: [{ name: '', type: 'address' }],
    },
] as const;
import {
    CTF_EXCHANGE,
    NEG_RISK_CTF_EXCHANGE,
    USDC_E,
    COLLATERAL_V2,
    CTF,
} from '../services/trading/signing';

// ─── Feature flag ────────────────────────────────────────────────────────────

declare global {
    interface Window {
        ENV?: {
            ENABLE_GASLESS_RELAYER?: string;
        };
    }
}

function isGaslessRelayerEnabled(): boolean {
    // Safe to call during SSR — defaults to true so no behaviour change on server.
    if (typeof window === 'undefined') return true;
    const val = window.ENV?.ENABLE_GASLESS_RELAYER ?? 'true';
    return val !== 'false' && val !== '0' && val !== 'no';
}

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

function isAddressLike(value: unknown): value is Address {
    return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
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

interface CreateProxySig {
    v: number;
    r: `0x${string}`;
    s: `0x${string}`;
}

/**
 * Split a 65-byte EIP-712 signature into the (v, r, s) tuple the Polymarket
 * SafeProxyFactory expects in `createProxy(...)`. Some wallets return v=0/1
 * (legacy yParity); we normalise to 27/28 since `ECDSA.recover` only accepts
 * those.
 */
function splitCreateProxySignature(sig: `0x${string}`): CreateProxySig {
    if (!/^0x[0-9a-fA-F]{130}$/.test(sig)) {
        throw new Error('Invalid CreateProxy signature length');
    }
    const r = (`0x${sig.slice(2, 66)}`) as `0x${string}`;
    const s = (`0x${sig.slice(66, 130)}`) as `0x${string}`;
    let v = parseInt(sig.slice(130, 132), 16);
    if (v < 27) v += 27;
    if (v !== 27 && v !== 28) {
        throw new Error(`Unexpected CreateProxy signature v=${v}`);
    }
    return { v, r, s };
}

async function relayerDeploySafe(
    userAddress: Address,
    createSig: CreateProxySig | null,
): Promise<Address> {
    const idempotencyKey = makeIdempotencyKey('deploy-safe');
    const res = await fetch('/api/relayer/deploy-safe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            userAddress,
            createSig,
            idempotencyKey,
        }),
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
    signTypedDataAsync: ReturnType<typeof useSignTypedData>['signTypedDataAsync'],
): Promise<{ headers: Record<string, string> }> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = 0; // Polymarket uses nonce 0 for API key creation/derivation

    const signature = await signTypedDataAsync({
        // CLOB auth must always be signed for Polygon (137). Using the
        // currently-selected wallet chain can mint/derive credentials in the
        // wrong context, which then resolves balances against the wrong funder.
        domain: { ...CLOB_DOMAIN, chainId: 137 },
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
    const { address } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();
    const { setTradingState } = useStore();
    const [isLoading, setIsLoading] = useState(false);

    /**
     * Resolve the effective Polymarket trading wallet.
     *  - If polymarket.com already provisioned a browser-wallet Safe, use it as
     *    the funder with sigType=2.
     *  - Else if a relayer-deployed Safe is persisted locally, keep using it.
     *  - Otherwise fall back to direct EOA trading (sigType=0). This preserves
     *    the pre-Option C working flow for existing users.
     */
    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;

        // Discover the user's Polymarket Gnosis Safe by calling
        // computeProxyAddress(user) on the verified factory. This is the same
        // deterministic address polymarket.com uses for sigType=2 wallets.
        // We then verify the Safe is actually deployed (has bytecode) before
        // treating it as the funder.
        let computedSafe: Address | null = null;
        if (publicClient) {
            try {
                const result = (await publicClient.readContract({
                    address: POLY_PROXY_FACTORY,
                    abi: POLY_PROXY_FACTORY_ABI,
                    functionName: 'computeProxyAddress',
                    args: [address as Address],
                })) as Address;
                if (
                    isAddressLike(result) &&
                    result.toLowerCase() !== address.toLowerCase()
                ) {
                    computedSafe = result;
                    const code = await publicClient.getCode({ address: result });
                    if (code && code !== '0x') {
                        setTradingState('proxyAddress', result);
                        setTradingState('signatureType', 2);
                        setTradingState('isProxyDeployed', true);
                        return result;
                    }
                }
            } catch {
                // Network / RPC failure — fall through to persisted/EOA path.
            }
        }

        // If on-chain lookup found no deployed Safe but we previously deployed
        // a relayer Safe, keep that local Safe as the trading funder.
        const persisted = useStore.getState().trading;
        const persistedProxy = persisted.proxyAddress;

        // Migration guard: any persisted sigType=2 Safe that does NOT match
        // `computeProxyAddress(EOA)` was deployed via the old standard Gnosis
        // factory and will be rejected by CLOB (which derives the expected
        // funder from the Polymarket factory). Clear it so step 1 re-deploys
        // at the correct deterministic address.
        if (
            persisted.signatureType === 2 &&
            isAddressLike(persistedProxy) &&
            computedSafe &&
            persistedProxy.toLowerCase() !== computedSafe.toLowerCase()
        ) {
            console.warn('[enable-trading] persisted Safe does not match Polymarket factory; clearing.', {
                persistedProxy,
                expected: computedSafe,
            });
            setTradingState('proxyAddress', '');
            setTradingState('signatureType', 2);
            setTradingState('isProxyDeployed', false);
            setTradingState('isApiEnabled', false);
            setTradingState('isTokensApproved', false);
            setTradingState('apiKeys', null);
            return null;
        }

        if (
            persisted.signatureType === 2 &&
            persisted.isProxyDeployed &&
            isAddressLike(persistedProxy) &&
            persistedProxy.toLowerCase() !== address.toLowerCase()
        ) {
            setTradingState('proxyAddress', persistedProxy);
            setTradingState('signatureType', 2);
            setTradingState('isProxyDeployed', true);
            return persistedProxy;
        }

        // Migrate any user previously parked on the EOA-as-funder fallback
        // (sigType=0, proxyAddress===EOA). Reset trading state so step 1 can
        // deploy a relayer Safe and graduate them to true gasless trading.
        // Approvals/API keys must be re-derived against the new Safe, so we
        // clear those flags too.
        if (
            persisted.signatureType === 0 &&
            isAddressLike(persistedProxy) &&
            persistedProxy.toLowerCase() === address.toLowerCase()
        ) {
            setTradingState('proxyAddress', '');
            setTradingState('signatureType', 2);
            setTradingState('isProxyDeployed', false);
            setTradingState('isApiEnabled', false);
            setTradingState('isTokensApproved', false);
            setTradingState('apiKeys', null);
            return null;
        }

        // No Safe found anywhere — leave isProxyDeployed=false so the modal
        // prompts the user to spin up a relayer-deployed Safe in step 1.
        // We never fall back to EOA-as-funder because that would force the
        // user to pay MATIC for token approvals.
        setTradingState('signatureType', 2);
        setTradingState('isProxyDeployed', false);
        return null;
    }, [address, publicClient, setTradingState]);

    useEffect(() => {
        if (address) {
            checkProxyAddress();
        }
    }, [address, checkProxyAddress]);

    /**
     * Deploy (or recover) the user's Polymarket Safe so it can be used as the
     * sigType=2 funder.
     *
     *  - If `computeProxyAddress(EOA)` already has bytecode (e.g. polymarket.com
     *    or a previous relayer deploy), we just adopt it — no signature needed.
     *  - Otherwise we ask the user to sign the `CreateProxy` EIP-712 payload
     *    (paymentToken=0, payment=0, paymentReceiver=0) against the factory's
     *    pinned domain, then forward `(v, r, s)` to the relayer which calls
     *    `createProxy(...)` and pays the gas.
     */
    const deployProxy = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            const existingTrading = useStore.getState().trading;
            if (
                existingTrading.signatureType === 2 &&
                existingTrading.isProxyDeployed &&
                isAddressLike(existingTrading.proxyAddress) &&
                existingTrading.proxyAddress.toLowerCase() !== address.toLowerCase()
            ) {
                return;
            }

            const proxy = await checkProxyAddress();
            if (proxy) {
                return;
            }

            // No deployed Safe — fall back to relayer-funded deploy. Requires
            // the user to authorise the deploy via a free EIP-712 signature.
            if (!isGaslessRelayerEnabled()) {
                throw new Error(
                    'No Polymarket Safe found. Please complete onboarding on polymarket.com to set up a trading wallet.',
                );
            }

            // Sign the CreateProxy struct that the on-chain factory verifies
            // via ECDSA.recover. Free deploy → all three fields are zeros.
            const rawSig = await signTypedDataAsync({
                domain: POLY_PROXY_FACTORY_DOMAIN,
                types: { CreateProxy: CLOB_TYPES.CreateProxy },
                primaryType: 'CreateProxy',
                message: {
                    paymentToken: '0x0000000000000000000000000000000000000000' as Address,
                    payment: 0n,
                    paymentReceiver: '0x0000000000000000000000000000000000000000' as Address,
                },
            });
            const createSig = splitCreateProxySignature(rawSig as `0x${string}`);

            const deployedSafe = await relayerDeploySafe(address as Address, createSig);
            setTradingState('proxyAddress', deployedSafe);
            setTradingState('signatureType', 2);
            setTradingState('isProxyDeployed', true);
        } finally {
            setIsLoading(false);
        }
    }, [address, checkProxyAddress, setTradingState, signTypedDataAsync]);

    /**
     * Fetch existing CLOB API credentials (GET /auth/derive-api-key) — the
     * typical path for returning users. Falls back to POST /auth/api-key to
     * create a new key pair if none exists. Only flips isApiEnabled after the
     * server confirms credentials.
     */
    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
        if (!useStore.getState().trading.isProxyDeployed) {
            throw new Error('Trading wallet not ready. Click Check Again on Step 1 first.');
        }
        setIsLoading(true);
        try {
            const { headers } = await signClobAuth(
                address as Address,
                signTypedDataAsync,
            );

            let keys: { apiKey: string; secret: string; passphrase: string } | null = null;

            // 1. Try creating fresh credentials first (matches
            // @polymarket/clob-client createOrDerive flow). This avoids
            // getting stuck on stale previously-derived keys.
            try {
                const res = await axios.post(`${CLOB_API_URL}/auth/api-key`, {}, { headers });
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

            // 2. Fallback: derive an existing credential set.
            if (!keys) {
                const res = await axios.get(`${CLOB_API_URL}/auth/derive-api-key`, { headers });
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
    }, [address, signTypedDataAsync, setTradingState]);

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

            // Best-effort: tell the CLOB to re-read the Safe's on-chain balance.
            // CLOB keeps an internal balance cache that starts at 0; without this
            // call it rejects orders with "balance: 0" even when the Safe is funded.
            const refreshClobBalance = async () => {
                const { apiKeys: keys } = useStore.getState().trading;
                if (!keys || !address) return;
                try {
                    await fetch('/api/trade', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            action: 'update-balance-allowance',
                            apiKeys: keys,
                            address,
                            sigType: 2,
                            assetType: 'COLLATERAL',
                        }),
                    });
                } catch (err) {
                    console.warn('[enable-trading] CLOB balance refresh failed (non-fatal):', err);
                }
            };

            // Read current state in parallel. V2 exchanges use pUSD as collateral
            // (`COLLATERAL_V2`), not USDC.e — that token was abandoned in the V2
            // cutover. Approving USDC.e on V2 contracts has no effect on order matching.
            const [usdcAllowCtf, usdcAllowNeg, ctfApprCtf, ctfApprNeg] = await Promise.all([
                publicClient.readContract({
                    address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, CTF_EXCHANGE],
                }) as Promise<bigint>,
                publicClient.readContract({
                    address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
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
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'approve',
                        args: [CTF_EXCHANGE, maxUint256],
                    }));
                }
            }
            if (usdcAllowNeg < THRESHOLD) {
                missingKinds.push('usdc-neg-risk-ctf');
                if (!isSafePath) {
                    txFns.push(() => writeContractAsync({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'approve',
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
                // Even if approvals were already set in a prior session, we
                // still need to refresh CLOB's balance cache — it may never
                // have been populated for this Safe address.
                await refreshClobBalance();
                setTradingState('isTokensApproved', true);
                return;
            }

            // The flag was previously true but on-chain says otherwise — the
            // relayer must have failed silently last time. Clear the stale
            // flag so the modal won't claim "Done" while the user retries.
            if (useStore.getState().trading.isTokensApproved) {
                console.warn('[enable-trading] approval flag was true but on-chain allowances are missing; clearing.', { owner, missingKinds });
                setTradingState('isTokensApproved', false);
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

                // Verify all four allowances are actually granted on-chain
                // before flipping the flag. The relayer can claim success
                // while the underlying SafeTx silently failed (now hardened
                // server-side, but we double-check anyway).
                const [vUsdcCtf, vUsdcNeg, vCtfCtf, vCtfNeg] = await Promise.all([
                    publicClient.readContract({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                        args: [owner, CTF_EXCHANGE],
                    }) as Promise<bigint>,
                    publicClient.readContract({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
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

                const stillMissing: string[] = [];
                if (vUsdcCtf < THRESHOLD) stillMissing.push('pUSD → CTF Exchange');
                if (vUsdcNeg < THRESHOLD) stillMissing.push('pUSD → Neg-Risk CTF Exchange');
                if (!vCtfCtf) stillMissing.push('Outcome tokens → CTF Exchange');
                if (!vCtfNeg) stillMissing.push('Outcome tokens → Neg-Risk CTF Exchange');

                if (stillMissing.length > 0) {
                    console.error('[enable-trading] post-approval verification failed', {
                        owner,
                        stillMissing,
                        readback: { vUsdcCtf: vUsdcCtf.toString(), vUsdcNeg: vUsdcNeg.toString(), vCtfCtf, vCtfNeg },
                        addresses: {
                            COLLATERAL_V2,
                            CTF,
                            CTF_EXCHANGE,
                            NEG_RISK_CTF_EXCHANGE,
                        },
                    });
                    throw new Error(
                        `Relayer reported success but on-chain allowances are still missing: ${stillMissing.join(', ')}. Check the relayer logs.`,
                    );
                }

                // Sync CLOB's balance cache after on-chain approvals are confirmed.
                await refreshClobBalance();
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



