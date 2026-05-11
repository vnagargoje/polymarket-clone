import { useState, useCallback, useEffect, useRef } from 'react';
import { useAccount, useSignTypedData, usePublicClient, useWalletClient } from 'wagmi';
import { encodeFunctionData, maxUint256, type Address } from 'viem';
import axios from 'axios';
import { RelayClient, RelayerTxType } from '@polymarket/builder-relayer-client';
import { useStore } from '../stores/useStore';
import type {
    TradingAccountClass,
    TradingNextAction,
    TradingOnboardingStatus,
} from '~/types';
import {
    CLOB_DOMAIN,
    CLOB_TYPES,
    CLOB_API_URL,
} from '../utils/clobAuth';
import {
    ORDER_DOMAIN,
    ORDER_TYPES,
    BYTES32_ZERO,
    POLY1271_TYPED_DATA_SIGN_TYPES,
    POLY1271_AUTH_SIGN_TYPES,
    buildPoly1271Signature,
    buildPoly1271AuthSignature,
    CTF_EXCHANGE,
    NEG_RISK_CTF_EXCHANGE,
    COLLATERAL_V2,
    CTF,
} from '../services/trading/signing';

const ERC20_ABI = [
    {
        name: 'balanceOf', type: 'function', stateMutability: 'view',
        inputs: [{ name: 'owner', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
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

function extractProxyFromResponse(data: any): Address | null {
    const candidate =
        data?.walletAddress ??
        data?.proxyAddress ??
        data?.proxy ??
        data?.data ??
        data?.safeAddress ??
        null;

    return isAddressLike(candidate) ? (candidate as Address) : null;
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
    sigType: number,
    proxyAddress?: Address,
): Promise<{ headers: Record<string, string>, authAddress: string }> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = 0;

    // The EOA always signs for itself. The ?signature_type=3 query param tells
    // the CLOB backend to link these credentials with the deposit wallet.
    // POLY_ADDRESS and the message 'address' are BOTH the EOA.
    const signature = await signTypedDataAsync({
        domain: { ...CLOB_DOMAIN, chainId: 137 },
        types: CLOB_TYPES,
        primaryType: 'ClobAuth',
        message: {
            address,   // EOA address
            timestamp,
            nonce: BigInt(nonce),
            message: CLOB_AUTH_MESSAGE,
        },
    });

    return {
        headers: {
            POLY_ADDRESS: address,  // EOA address
            POLY_SIGNATURE: signature,
            POLY_TIMESTAMP: timestamp,
            POLY_NONCE: nonce.toString(),
        },
        authAddress: address,  // Keys are linked to EOA
    };
}

export function useEnableTrading() {
    const { address } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const publicClient = usePublicClient();
    const { data: walletClient } = useWalletClient();
    const { setTradingState } = useStore();
    const [isLoading, setIsLoading] = useState(false);
    const resolveInFlightRef = useRef<Promise<{ status: TradingOnboardingStatus; next: TradingNextAction }> | null>(null);
    const lastResolveStartedAtRef = useRef<number>(0);

    const setMachineState = useCallback((
        onboardingStatus: TradingOnboardingStatus,
        nextRequiredAction: TradingNextAction,
        accountClass?: TradingAccountClass,
        lastError?: string | null,
    ) => {
        setTradingState('onboardingStatus', onboardingStatus);
        setTradingState('nextRequiredAction', nextRequiredAction);
        if (accountClass) {
            setTradingState('accountClass', accountClass);
        }
        if (typeof lastError !== 'undefined') {
            setTradingState('lastError', lastError);
        }
        setTradingState('lastResolvedAt', Date.now());
    }, [setTradingState]);

    const getRelayerClient = useCallback(() => {
        if (!walletClient) {
            throw new Error('Wallet signer is not ready. Reconnect your wallet and retry.');
        }
        const host = typeof window !== 'undefined' ? `${window.location.origin}/api/relayer` : '/api/relayer';
        return new RelayClient(host, 137, walletClient as any, undefined, RelayerTxType.SAFE);
    }, [walletClient]);

    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;

        const currentState = useStore.getState().trading;
        if (
            currentState.proxyAddress &&
            currentState.ownerAddress?.toLowerCase() === address.toLowerCase()
        ) {
            return currentState.proxyAddress as Address;
        }

        try {
            const resp = await axios.get('/api/clob/data/proxy', {
                params: { address },
            });
            const proxy = extractProxyFromResponse(resp.data);

            if (isAddressLike(proxy) && proxy.toLowerCase() !== address.toLowerCase()) {
                setTradingState('ownerAddress', address);
                setTradingState('depositWalletAddress', proxy);
                setTradingState('proxyAddress', proxy);
                setTradingState('signatureType', 2);
                setTradingState('isWalletReady', true);
                setTradingState('isProxyDeployed', true);
                return proxy as Address;
            }
        } catch {
            const existing = useStore.getState().trading;
            if (
                (existing.signatureType === 2 || existing.signatureType === 3) &&
                isAddressLike(existing.proxyAddress) &&
                existing.ownerAddress?.toLowerCase() === address.toLowerCase()
            ) {
                return existing.proxyAddress as Address;
            }
        }

        try {
            const relayer = getRelayerClient();
            const depositWalletAddr = await relayer.deriveDepositWalletAddress() as Address;
            if (isAddressLike(depositWalletAddr) && publicClient) {
                const bytecode = await publicClient.getBytecode({ address: depositWalletAddr });
                const isDeployed = bytecode && bytecode.length > 2;
                if (isDeployed) {
                    setTradingState('ownerAddress', address);
                    setTradingState('depositWalletAddress', depositWalletAddr);
                    setTradingState('proxyAddress', depositWalletAddr);
                    setTradingState('signatureType', 3);
                    setTradingState('isWalletReady', true);
                    setTradingState('isProxyDeployed', true);
                    return depositWalletAddr;
                }
            }
        } catch {
            // Relayer unavailable or derivation failed — fall through to null.
        }

        return null;
    }, [address, getRelayerClient, publicClient, setTradingState]);

    const resolveAccountState = useCallback(async (force = false) => {
        if (resolveInFlightRef.current) {
            return resolveInFlightRef.current;
        }

        const now = Date.now();
        if (!force && now - lastResolveStartedAtRef.current < 1000) {
            const tradingState = useStore.getState().trading;
            return {
                status: tradingState.onboardingStatus,
                next: tradingState.nextRequiredAction,
            } as { status: TradingOnboardingStatus; next: TradingNextAction };
        }

        lastResolveStartedAtRef.current = now;

        const run = (async () => {
            if (!address) {
                setMachineState('disconnected', 'connect_wallet', 'unknown', null);
                return {
                    status: 'disconnected' as TradingOnboardingStatus,
                    next: 'connect_wallet' as TradingNextAction,
                };
            }

            setMachineState('checking', 'check_status', undefined, null);

            try {
                const proxy = await checkProxyAddress();
                const persisted = useStore.getState().trading;

                if (!proxy) {
                    setMachineState('needs_registration', 'register_wallet', 'fresh_wallet', null);
                    return {
                        status: 'needs_registration' as TradingOnboardingStatus,
                        next: 'register_wallet' as TradingNextAction,
                    };
                }

                const accountClass: TradingAccountClass =
                    persisted.isApiEnabled || persisted.isTokensApproved || !!persisted.apiKeys
                        ? 'returning_app_wallet'
                        : 'existing_polymarket_wallet';

                if (publicClient) {
                    const proxyBalance = await publicClient.readContract({
                        address: COLLATERAL_V2,
                        abi: ERC20_ABI,
                        functionName: 'balanceOf',
                        args: [proxy],
                        blockTag: 'latest',
                    }) as bigint;

                    if (proxyBalance <= 0n) {
                        setMachineState('needs_deposit', 'deposit_funds', accountClass, null);
                        return {
                            status: 'needs_deposit' as TradingOnboardingStatus,
                            next: 'deposit_funds' as TradingNextAction,
                        };
                    }
                }

                if (!persisted.isApiEnabled || !persisted.apiKeys) {
                    setMachineState('needs_api_key', 'enable_api', accountClass, null);
                    return {
                        status: 'needs_api_key' as TradingOnboardingStatus,
                        next: 'enable_api' as TradingNextAction,
                    };
                }

                if (publicClient) {
                    const approvalOwner = (
                        (persisted.signatureType === 2 || persisted.signatureType === 3) && proxy
                            ? proxy
                            : address
                    ) as Address;
                    const threshold = maxUint256 / 2n;
                    const [usdcAllowCtf, usdcAllowNeg, ctfApprCtf, ctfApprNeg] = await Promise.all([
                        publicClient.readContract({
                            address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                            args: [approvalOwner, CTF_EXCHANGE],
                            blockTag: 'latest',
                        }) as Promise<bigint>,
                        publicClient.readContract({
                            address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                            args: [approvalOwner, NEG_RISK_CTF_EXCHANGE],
                            blockTag: 'latest',
                        }) as Promise<bigint>,
                        publicClient.readContract({
                            address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                            args: [approvalOwner, CTF_EXCHANGE],
                            blockTag: 'latest',
                        }) as Promise<boolean>,
                        publicClient.readContract({
                            address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                            args: [approvalOwner, NEG_RISK_CTF_EXCHANGE],
                            blockTag: 'latest',
                        }) as Promise<boolean>,
                    ]);
                    const approvalsReady =
                        usdcAllowCtf >= threshold &&
                        usdcAllowNeg >= threshold &&
                        ctfApprCtf &&
                        ctfApprNeg;
                    setTradingState('isTokensApproved', approvalsReady);
                    setTradingState('isApprovalsReady', approvalsReady);
                    if (!approvalsReady) {
                        setMachineState('needs_approvals', 'approve_tokens', accountClass, null);
                        return {
                            status: 'needs_approvals' as TradingOnboardingStatus,
                            next: 'approve_tokens' as TradingNextAction,
                        };
                    }
                } else if (!persisted.isTokensApproved) {
                    setMachineState('needs_approvals', 'approve_tokens', accountClass, null);
                    return {
                        status: 'needs_approvals' as TradingOnboardingStatus,
                        next: 'approve_tokens' as TradingNextAction,
                    };
                }

                setMachineState('ready', 'none', accountClass, null);
                return {
                    status: 'ready' as TradingOnboardingStatus,
                    next: 'none' as TradingNextAction,
                };
            } catch (err) {
                const message = err && typeof err === 'object' && 'message' in err
                    ? String((err as any).message || 'Failed to resolve account state')
                    : String(err || 'Failed to resolve account state');
                setMachineState('error', 'check_status', undefined, message);
                throw err;
            }
        })();

        resolveInFlightRef.current = run;
        try {
            return await run;
        } finally {
            resolveInFlightRef.current = null;
        }
    }, [address, checkProxyAddress, publicClient, setMachineState, setTradingState]);

    useEffect(() => {
        if (!address) return;
        resolveAccountState().catch(() => {
            // State machine has already been moved to "error" in resolver.
        });
    }, [address, resolveAccountState]);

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
            const resolved = await checkProxyAddress();
            if (resolved) return;

            const relayer = getRelayerClient();
            let proxyAddress: Address | null = null;

            try {
                const response = await relayer.deploy();
                const deployed = await response.wait();
                if (deployed?.proxyAddress && isAddressLike(deployed.proxyAddress)) {
                    proxyAddress = deployed.proxyAddress as Address;
                }
            } catch (err) {
                if (!isSafeAlreadyDeployedError(err)) {
                    throw err;
                }
                try {
                    const expected: unknown = await (relayer as any).getExpectedSafe();
                    if (isAddressLike(expected)) {
                        proxyAddress = expected as Address;
                    }
                } catch {
                    // getExpectedSafe failed — fall through to CLOB polling.
                }
            }

            if (proxyAddress && proxyAddress.toLowerCase() !== address.toLowerCase()) {
                setProxyReady(proxyAddress);
                return;
            }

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

    const bridgeRegisterWallet = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        setMachineState('waiting_for_proxy', 'wait_proxy', 'fresh_wallet', null);
        try {
            const resolved = await checkProxyAddress();
            if (resolved) {
                await resolveAccountState(true);
                return;
            }

            const relayer = getRelayerClient();
            const depositWalletAddr = await relayer.deriveDepositWalletAddress() as Address;

            setTradingState('setupStatusMessage', 'Deploying trading wallet...');
            const response = await relayer.deployDepositWallet();
            await response.wait();

            setTradingState('ownerAddress', address);
            setTradingState('depositWalletAddress', depositWalletAddr as Address);
            setTradingState('proxyAddress', depositWalletAddr as Address);
            setTradingState('signatureType', 3);
            setTradingState('isWalletReady', true);
            setTradingState('isProxyDeployed', true);
            setTradingState('setupStatusMessage', '');

            await resolveAccountState(true);
        } catch (err) {
            const message = err && typeof err === 'object' && 'message' in err
                ? String((err as any).message || 'Wallet deployment failed')
                : String(err || 'Wallet deployment failed');
            setMachineState('error', 'register_wallet', undefined, message);
            throw err;
        } finally {
            setIsLoading(false);
        }
    }, [address, checkProxyAddress, getRelayerClient, resolveAccountState, setMachineState, setTradingState]);

    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
        const addrAtStart = address;

        const trading = useStore.getState().trading;
        if (!trading.isProxyDeployed || !trading.proxyAddress) {
            throw new Error('Wallet setup incomplete. Please complete Step 1 first.');
        }
        const sigTypeNow = trading.signatureType;
        if (sigTypeNow !== 0 && sigTypeNow !== 2 && sigTypeNow !== 3) {
            throw new Error('Unrecognised signature type. Please complete Step 1 again.');
        }

        // For Proxy/Deposit wallets, the API key must be derived FOR the proxy address.
        // We sign the ClobAuth message using the owner (EOA) but the identity in the message is the Proxy.
        const derivationAddress = (sigTypeNow === 2 || sigTypeNow === 3)
            ? (trading.proxyAddress as Address)
            : (address as Address);

        setIsLoading(true);
        setMachineState('needs_api_key', 'enable_api', undefined, null);
        try {
            const { headers, authAddress } = await signClobAuth(
                address as Address, 
                signTypedDataAsync, 
                trading.signatureType, 
                trading.proxyAddress as Address
            );

            const addrNow = useStore.getState().walletAddress;
            if (addrNow && addrNow.toLowerCase() !== addrAtStart.toLowerCase()) {
                throw new Error(
                    'Your wallet was switched after signing. The API key derivation was cancelled to prevent a stale-credentials bug. Please retry.',
                );
            }

            let keys: { apiKey: string; secret: string; passphrase: string } | null = null;

            // For Proxy wallets (Type 2/3), we MUST pass signature_type in query param
            const qp = (trading.signatureType === 2 || trading.signatureType === 3) 
                ? `?signature_type=${trading.signatureType}` 
                : '';

            try {
                const res = await axios.post(`${CLOB_API_URL}/auth/api-key${qp}`, {}, { headers });
                if (res.data?.apiKey && res.data?.secret && res.data?.passphrase) {
                    keys = {
                        apiKey: res.data.apiKey,
                        secret: res.data.secret,
                        passphrase: res.data.passphrase,
                    };
                }
            } catch (err) {
                const msg = err && typeof err === 'object' && 'message' in err ? (err as any).message : String(err);
                if (msg.includes('"from"') || msg.includes('does not match')) {
                    throw new Error(
                        'Auth mismatch: the address that signed does not match the address making the request. This typically means your wallet was switched. Please reconnect and retry.',
                    );
                }
            }

            if (!keys) {
                const res = await axios.get(`${CLOB_API_URL}/auth/derive-api-key${qp}`, { headers });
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

            // Keys are owned by the EOA (authAddress = EOA after our revert)
            setTradingState('ownerAddress', authAddress);
            setTradingState('apiKeys', keys);
            setTradingState('isApiEnabled', true);
            await resolveAccountState(true);
        } catch (err) {
            const errStr = String(err);
            if (errStr.includes('does not match auth') || errStr.includes('from') && errStr.includes('does not match')) {
                throw new Error(
                    'Your wallet changed during API-key derivation (mismatch between "from" and "auth" addresses). Please reconnect your original wallet and retry Step 2.',
                );
            }
            const message = err && typeof err === 'object' && 'message' in err
                ? String((err as any).message || 'API key derivation failed')
                : String(err || 'API key derivation failed');
            setMachineState('error', 'enable_api', undefined, message);
            throw err;
        } finally {
            setIsLoading(false);
        }
    }, [address, resolveAccountState, setMachineState, setTradingState, signTypedDataAsync]);

    const approveTokens = useCallback(async () => {
        if (!address || !publicClient) return;
        setIsLoading(true);
        setMachineState('needs_approvals', 'approve_tokens', undefined, null);
        try {
            const trading = useStore.getState().trading;
            const owner = (
                (trading.signatureType === 2 || trading.signatureType === 3) && trading.proxyAddress
                    ? trading.proxyAddress
                    : address
            ) as Address;
            const threshold = maxUint256 / 2n;

            const [usdcAllowCtf, usdcAllowNeg, ctfApprCtf, ctfApprNeg] = await Promise.all([
                publicClient.readContract({
                    address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, CTF_EXCHANGE],
                    blockTag: 'latest',
                }) as Promise<bigint>,
                publicClient.readContract({
                    address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, NEG_RISK_CTF_EXCHANGE],
                    blockTag: 'latest',
                }) as Promise<bigint>,
                publicClient.readContract({
                    address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                    args: [owner, CTF_EXCHANGE],
                    blockTag: 'latest',
                }) as Promise<boolean>,
                publicClient.readContract({
                    address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                    args: [owner, NEG_RISK_CTF_EXCHANGE],
                    blockTag: 'latest',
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
                await resolveAccountState(true);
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
                        blockTag: 'latest',
                    }) as Promise<bigint>,
                    publicClient.readContract({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                        args: [owner, NEG_RISK_CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<bigint>,
                    publicClient.readContract({
                        address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                        args: [owner, CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<boolean>,
                    publicClient.readContract({
                        address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                        args: [owner, NEG_RISK_CTF_EXCHANGE],
                        blockTag: 'latest',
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
                await resolveAccountState(true);
                return;
            }

            if (trading.signatureType === 3) {
                const relayer = getRelayerClient();
                const calls: Array<{ target: Address; value: string; data: `0x${string}` }> = [];

                if (missing.usdcCtf) {
                    calls.push({
                        target: COLLATERAL_V2,
                        value: '0',
                        data: encodeFunctionData({
                            abi: ERC20_ABI,
                            functionName: 'approve',
                            args: [CTF_EXCHANGE, maxUint256],
                        }),
                    });
                }
                if (missing.usdcNeg) {
                    calls.push({
                        target: COLLATERAL_V2,
                        value: '0',
                        data: encodeFunctionData({
                            abi: ERC20_ABI,
                            functionName: 'approve',
                            args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
                        }),
                    });
                }
                if (missing.ctfCtf) {
                    calls.push({
                        target: CTF,
                        value: '0',
                        data: encodeFunctionData({
                            abi: ERC1155_ABI,
                            functionName: 'setApprovalForAll',
                            args: [CTF_EXCHANGE, true],
                        }),
                    });
                }
                if (missing.ctfNeg) {
                    calls.push({
                        target: CTF,
                        value: '0',
                        data: encodeFunctionData({
                            abi: ERC1155_ABI,
                            functionName: 'setApprovalForAll',
                            args: [NEG_RISK_CTF_EXCHANGE, true],
                        }),
                    });
                }

                const deadline = Math.floor(Date.now() / 1000 + 300).toString();
                const relayedBatch = await relayer.executeDepositWalletBatch(calls, owner, deadline);
                const relayedResult = await relayedBatch.wait();
                if (!relayedResult?.transactionHash) {
                    throw new Error('Approval batch was submitted but not confirmed yet. Please retry in a few seconds.');
                }

                const [usdcAllowCtfAfter, usdcAllowNegAfter, ctfApprCtfAfter, ctfApprNegAfter] = await Promise.all([
                    publicClient.readContract({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                        args: [owner, CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<bigint>,
                    publicClient.readContract({
                        address: COLLATERAL_V2, abi: ERC20_ABI, functionName: 'allowance',
                        args: [owner, NEG_RISK_CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<bigint>,
                    publicClient.readContract({
                        address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                        args: [owner, CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<boolean>,
                    publicClient.readContract({
                        address: CTF, abi: ERC1155_ABI, functionName: 'isApprovedForAll',
                        args: [owner, NEG_RISK_CTF_EXCHANGE],
                        blockTag: 'latest',
                    }) as Promise<boolean>,
                ]);

                if (!(usdcAllowCtfAfter >= threshold && usdcAllowNegAfter >= threshold && ctfApprCtfAfter && ctfApprNegAfter)) {
                    throw new Error('Approvals are still pending on-chain. Please retry Step 3 in a few seconds.');
                }

                setTradingState('isTokensApproved', true);
                setTradingState('isApprovalsReady', true);
                await resolveAccountState(true);
                return;
            }

            if (trading.signatureType === 0) {
                if (!walletClient) {
                    throw new Error('Wallet not ready. Reconnect your wallet and retry approvals.');
                }
                if (missing.usdcCtf) {
                    await walletClient.writeContract({
                        address: COLLATERAL_V2,
                        abi: ERC20_ABI,
                        functionName: 'approve',
                        args: [CTF_EXCHANGE, maxUint256],
                    });
                }
                if (missing.usdcNeg) {
                    await walletClient.writeContract({
                        address: COLLATERAL_V2,
                        abi: ERC20_ABI,
                        functionName: 'approve',
                        args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
                    });
                }
                if (missing.ctfCtf) {
                    await walletClient.writeContract({
                        address: CTF,
                        abi: ERC1155_ABI,
                        functionName: 'setApprovalForAll',
                        args: [CTF_EXCHANGE, true],
                    });
                }
                if (missing.ctfNeg) {
                    await walletClient.writeContract({
                        address: CTF,
                        abi: ERC1155_ABI,
                        functionName: 'setApprovalForAll',
                        args: [NEG_RISK_CTF_EXCHANGE, true],
                    });
                }
                setTradingState('isTokensApproved', true);
                setTradingState('isApprovalsReady', true);
                await resolveAccountState(true);
                return;
            }

            throw new Error('Unexpected wallet mode. Please complete Step 1 again.');
        } catch (err) {
            const responseData = err && typeof err === 'object' ? (err as any)?.response?.data : null;
            const status = err && typeof err === 'object' ? (err as any)?.response?.status : undefined;
            const rawMessage = err && typeof err === 'object' && 'message' in err
                ? String((err as any).message || 'Approval failed')
                : String(err || 'Approval failed');
            const detail = responseData?.detail ? String(responseData.detail) : '';
            const isRelayerProxyFailure =
                status === 502 &&
                (responseData?.error === 'Relayer proxy failed' || /fetch failed|ENOTFOUND|EAI_AGAIN/i.test(detail));
            const message = isRelayerProxyFailure
                ? 'Polymarket relayer is temporarily unreachable. Approval was not marked complete; click Check Again, then retry Approve Tokens in a few seconds.'
                : rawMessage;

            setTradingState('isTokensApproved', false);
            setTradingState('isApprovalsReady', false);
            setMachineState('needs_approvals', 'approve_tokens', undefined, message);
            throw new Error(message);
        } finally {
            setIsLoading(false);
        }
    }, [address, getRelayerClient, publicClient, resolveAccountState, setMachineState, setTradingState, walletClient]);

    const triggerReResolution = useCallback(async () => {
        try {
            await resolveAccountState(true);
        } catch (err) {
            console.warn('[triggerReResolution] State resolution failed (expected in error states):', err);
        }
    }, [resolveAccountState]);

    return {
        isLoading,
        deployProxy,
        bridgeRegisterWallet,
        deriveApiKeys,
        approveTokens,
        checkProxyAddress,
        resolveAccountState,
        triggerReResolution,
    };
}
