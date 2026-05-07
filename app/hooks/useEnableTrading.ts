import { useState, useCallback, useEffect } from 'react';
import { useAccount, useSignTypedData, usePublicClient, useWalletClient } from 'wagmi';
import { encodeFunctionData, maxUint256, type Address } from 'viem';
import axios from 'axios';
import { RelayClient, RelayerTxType } from '@polymarket/builder-relayer-client';
import { useStore } from '../stores/useStore';
import {
    CLOB_DOMAIN,
    CLOB_TYPES,
    CLOB_API_URL,
} from '../utils/clobAuth';
import {
    CTF_EXCHANGE,
    NEG_RISK_CTF_EXCHANGE,
    COLLATERAL_V2,
    CTF,
} from '../services/trading/signing';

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

const CLOB_AUTH_MESSAGE = 'This message attests that I control the given wallet';

function isAddressLike(value: unknown): value is Address {
    return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
}

function isSafeAlreadyDeployedError(err: unknown): boolean {
    const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as any).message || '').toLowerCase()
        : String(err || '').toLowerCase();

    return (
        msg.includes('already deployed') ||
        msg.includes('safe already') ||
        msg.includes('safe exists') ||
        /^0x[0-9a-f]{8,}$/.test(msg.trim())
    );
}

async function signClobAuth(
    address: Address,
    signTypedDataAsync: ReturnType<typeof useSignTypedData>['signTypedDataAsync'],
): Promise<{ headers: Record<string, string> }> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = 0;

    const signature = await signTypedDataAsync({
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
    const publicClient = usePublicClient();
    const { data: walletClient } = useWalletClient();
    const { setTradingState } = useStore();
    const [isLoading, setIsLoading] = useState(false);

    const getRelayerClient = useCallback(() => {
        if (!walletClient) {
            throw new Error('Wallet signer is not ready. Reconnect your wallet and retry.');
        }
        const host = typeof window !== 'undefined' ? `${window.location.origin}/api/relayer` : '/api/relayer';
        return new RelayClient(host, 137, walletClient as any, undefined, RelayerTxType.SAFE);
    }, [walletClient]);

    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;

        // If we already have a confirmed proxy for this exact owner address,
        // return it immediately without hitting the API. This prevents the
        // Trading Wallet from being wiped on every page load / market switch.
        const currentState = useStore.getState().trading;
        if (
            currentState.proxyAddress &&
            currentState.ownerAddress?.toLowerCase() === address.toLowerCase()
        ) {
            return currentState.proxyAddress as Address;
        }

        try {
            const resp = await axios.get('/api/trading-wallet', {
                params: { address },
            });
            const proxy = resp.data?.walletAddress || resp.data?.proxyAddress;

            if (isAddressLike(proxy) && proxy.toLowerCase() !== address.toLowerCase()) {
                setTradingState('ownerAddress', address);
                setTradingState('depositWalletAddress', proxy);
                setTradingState('proxyAddress', proxy);
                setTradingState('signatureType', 2);
                setTradingState('isWalletReady', true);
                setTradingState('isProxyDeployed', true);
                return proxy as Address;
            }

            // API succeeded but returned no proxy — only clear if we don't
            // already have one persisted (trust the stored value over a blank response).
            if (!currentState.proxyAddress) {
                setTradingState('ownerAddress', address);
                setTradingState('depositWalletAddress', null);
                setTradingState('proxyAddress', null);
                setTradingState('signatureType', 2);
                setTradingState('isWalletReady', false);
                setTradingState('isProxyDeployed', false);
            }
            return currentState.proxyAddress as Address | null;
        } catch {
            // API call failed (network, CLOB downtime, etc.)
            // Preserve the existing proxy — do NOT wipe it just because the
            // API was temporarily unreachable.
            if (currentState.proxyAddress) {
                return currentState.proxyAddress as Address;
            }
            // No existing proxy and API failed — nothing we can do.
            return null;
        }
    }, [address, setTradingState]);

    useEffect(() => {
        if (!address) return;
        checkProxyAddress();
    }, [address, checkProxyAddress]);


    const setProxyReady = useCallback((proxy: Address) => {
        setTradingState('ownerAddress', address as Address);
        setTradingState('depositWalletAddress', proxy);
        setTradingState('proxyAddress', proxy);
        setTradingState('signatureType', 2);
        setTradingState('isWalletReady', true);
        setTradingState('isProxyDeployed', true);
    }, [address, setTradingState]);

    const deployProxy = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            // Fast path: CLOB or store already has the proxy linked.
            const resolved = await checkProxyAddress();
            if (resolved) return;

            const relayer = getRelayerClient();
            let proxyAddress: Address | null = null;

            try {
                const response = await relayer.deploy();
                const deployed = await response.wait();
                // Use the proxy address returned directly by the relayer.
                if (deployed?.proxyAddress && isAddressLike(deployed.proxyAddress)) {
                    proxyAddress = deployed.proxyAddress as Address;
                }
            } catch (err) {
                if (!isSafeAlreadyDeployedError(err)) {
                    throw err;
                }
                // Safe already deployed on-chain — derive the expected address
                // directly from the relayer (bypasses CLOB registration check).
                try {
                    const expected: unknown = await (relayer as any).getExpectedSafe();
                    if (isAddressLike(expected)) {
                        proxyAddress = expected as Address;
                    }
                } catch {
                    // getExpectedSafe failed — fall through to CLOB polling.
                }
            }

            // If we resolved an address directly, set state and we're done.
            if (proxyAddress && proxyAddress.toLowerCase() !== address.toLowerCase()) {
                setProxyReady(proxyAddress);
                return;
            }

            // Fallback: poll the CLOB-backed endpoint (handles users who already
            // completed Polymarket's own full onboarding previously).
            let linked = await checkProxyAddress();
            if (!linked) {
                for (let attempt = 0; attempt < 20; attempt += 1) {
                    await new Promise((res) => setTimeout(res, 1500));
                    linked = await checkProxyAddress();
                    if (linked) break;
                }
            }

            if (!linked) {
                throw new Error('Trading wallet deployed but is not yet visible. Please click Check Wallet again in a few seconds.');
            }
        } finally {
            setIsLoading(false);
        }
    }, [address, checkProxyAddress, getRelayerClient, setProxyReady]);

    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
        if (!useStore.getState().trading.isProxyDeployed) {
            throw new Error('Trading wallet not ready. Complete Step 1 first.');
        }
        if (useStore.getState().trading.signatureType !== 2) {
            throw new Error('Hosted trading wallet is required. Complete onboarding on polymarket.com and retry Step 1.');
        }

        setIsLoading(true);
        try {
            const { headers } = await signClobAuth(address as Address, signTypedDataAsync);

            let keys: { apiKey: string; secret: string; passphrase: string } | null = null;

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
                // Fallback below.
            }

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
                throw new Error('CLOB did not return API credentials.');
            }

            setTradingState('ownerAddress', address);
            setTradingState('apiKeys', keys);
            setTradingState('isApiEnabled', true);
        } finally {
            setIsLoading(false);
        }
    }, [address, signTypedDataAsync, setTradingState]);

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
            const threshold = maxUint256 / 2n;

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

            const missing = {
                usdcCtf: usdcAllowCtf < threshold,
                usdcNeg: usdcAllowNeg < threshold,
                ctfCtf: !ctfApprCtf,
                ctfNeg: !ctfApprNeg,
            };

            if (!missing.usdcCtf && !missing.usdcNeg && !missing.ctfCtf && !missing.ctfNeg) {
                setTradingState('isApprovalsReady', true);
                setTradingState('isTokensApproved', true);
                return;
            }

            if (trading.signatureType === 2) {
                const relayer = getRelayerClient();
                const txs: Array<{ to: Address; data: `0x${string}`; value: string }> = [];

                if (missing.usdcCtf) {
                    txs.push({
                        to: COLLATERAL_V2,
                        data: encodeFunctionData({
                            abi: ERC20_ABI,
                            functionName: 'approve',
                            args: [CTF_EXCHANGE, maxUint256],
                        }),
                        value: '0',
                    });
                }
                if (missing.usdcNeg) {
                    txs.push({
                        to: COLLATERAL_V2,
                        data: encodeFunctionData({
                            abi: ERC20_ABI,
                            functionName: 'approve',
                            args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
                        }),
                        value: '0',
                    });
                }
                if (missing.ctfCtf) {
                    txs.push({
                        to: CTF,
                        data: encodeFunctionData({
                            abi: ERC1155_ABI,
                            functionName: 'setApprovalForAll',
                            args: [CTF_EXCHANGE, true],
                        }),
                        value: '0',
                    });
                }
                if (missing.ctfNeg) {
                    txs.push({
                        to: CTF,
                        data: encodeFunctionData({
                            abi: ERC1155_ABI,
                            functionName: 'setApprovalForAll',
                            args: [NEG_RISK_CTF_EXCHANGE, true],
                        }),
                        value: '0',
                    });
                }

                const relayed = await relayer.execute(txs, 'Enable required Polymarket approvals');
                const relayedResult = await relayed.wait();
                if (!relayedResult?.transactionHash) {
                    throw new Error('Approval batch was submitted but not confirmed yet. Please retry in a few seconds.');
                }

                const [usdcAllowCtfAfter, usdcAllowNegAfter, ctfApprCtfAfter, ctfApprNegAfter] = await Promise.all([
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

                const approvalsReady =
                    usdcAllowCtfAfter >= threshold &&
                    usdcAllowNegAfter >= threshold &&
                    ctfApprCtfAfter &&
                    ctfApprNegAfter;

                if (!approvalsReady) {
                    throw new Error('Approvals are still pending on-chain. Please retry Step 3 in a few seconds.');
                }

                setTradingState('isTokensApproved', true);
                setTradingState('isApprovalsReady', true);
                return;
            }

            throw new Error('Expected a hosted trading wallet setup. Please complete Step 1 again.');
        } finally {
            setIsLoading(false);
        }
    }, [address, getRelayerClient, publicClient, setTradingState]);

    return {
        isLoading,
        deployProxy,
        deriveApiKeys,
        approveTokens,
        checkProxyAddress,
    };
}
