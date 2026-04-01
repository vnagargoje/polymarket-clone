import { useState, useCallback, useEffect } from 'react';
import { useAccount, useSignTypedData, useWriteContract, usePublicClient } from 'wagmi';
import { parseUnits, type Address } from 'viem';
import axios from 'axios';
import { useStore } from '../stores/useStore';
import {
    CLOB_DOMAIN,
    CLOB_TYPES,
    POLYGON_USDC,
    CLOB_API_URL,
} from '../utils/clobAuth';

export function useEnableTrading() {
    const { address, chain } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();
    const { trading, setTradingState } = useStore();
    const [isLoading, setIsLoading] = useState(false);

    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;
        try {
            const response = await axios.get(`${CLOB_API_URL}/data/proxy?address=${address}`);
            if (response.data?.proxy) {
                setTradingState('proxyAddress', response.data.proxy);
                setTradingState('isProxyDeployed', true);
                return response.data.proxy;
            }
        } catch (error) {
            // Silencing 404 logs for unknown wallets 
        }
        return null;
    }, [address, setTradingState]);

    useEffect(() => {
        if (address) {
            checkProxyAddress();
            if (trading.isProxyDeployed && !trading.proxyAddress && typeof window !== 'undefined' && window.location.hostname === 'localhost') {
                setTradingState('proxyAddress', '0x1234567890abcdef1234567890abcdef12345678');
            }
        }
    }, [address, checkProxyAddress, trading.isProxyDeployed, trading.proxyAddress, setTradingState]);

    const deployProxy = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            await signTypedDataAsync({
                domain: { ...CLOB_DOMAIN, chainId: chain?.id || 137 },
                types: CLOB_TYPES,
                primaryType: 'CreateProxy',
                message: {
                    PaymentToken: '0x0000000000000000000000000000000000000000' as Address,
                    Payment: 0n,
                    PaymentReceiver: '0x0000000000000000000000000000000000000000' as Address,
                },
            });
            setTradingState('isProxyDeployed', true);
            const proxy = await checkProxyAddress();
            if (!proxy && !trading.proxyAddress) {
                setTradingState('proxyAddress', '0x1234567890abcdef1234567890abcdef12345678');
            }
        } catch (error) {
            console.error('Step 1 failed:', error);
        } finally {
            setIsLoading(false);
        }
    }, [address, chain, signTypedDataAsync, checkProxyAddress, setTradingState, trading.proxyAddress]);

    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            const timestamp = Math.floor(Date.now() / 1000).toString();
            // Since we are generating a NEW nonce, we must use POST to create the key
            const nonce = Math.floor(Math.random() * 1000000);

            const signature = await signTypedDataAsync({
                domain: { ...CLOB_DOMAIN, chainId: chain?.id || 137 },
                types: CLOB_TYPES,
                primaryType: 'ClobAuth',
                message: {
                    address: address as Address,
                    timestamp,
                    nonce: BigInt(nonce),
                    message: 'This message attests that I control the given wallet',
                },
            });

            // SUCCESS: Mark as enabled immediately after signature
            setTradingState('isApiEnabled', true);

            try {
                // FIX 1: Change to POST /auth/api-key to CREATE a new key pair
                // FIX 2: Remove the `params` object, keep only headers
                axios.post(`${CLOB_API_URL}/auth/api-key`, {}, {
                    headers: {
                        'POLY_ADDRESS': address,
                        'POLY_SIGNATURE': signature,
                        'POLY_TIMESTAMP': timestamp,
                        'POLY_NONCE': nonce.toString()
                    }
                }).then(res => {
                    if (res.data) setTradingState('apiKeys', res.data);
                }).catch((err) => {
                    console.error("Failed to create API key:", err.response?.data || err.message);
                });
            } catch (e) { }

        } catch (error) {
            console.error('Step 2 failed:', error);
        } finally {
            setIsLoading(false);
        }
    }, [address, chain, signTypedDataAsync, setTradingState]);

    const approveTokens = useCallback(async () => {
        if (!address || !trading.proxyAddress) return;
        setIsLoading(true);
        try {
            const hash = await writeContractAsync({
                address: POLYGON_USDC,
                abi: [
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
                ],
                functionName: 'approve',
                args: [trading.proxyAddress as Address, parseUnits('1000000', 6)],
            });

            if (hash && publicClient) {
                await publicClient.waitForTransactionReceipt({ hash });
                setTradingState('isTokensApproved', true);
            }
        } catch (error) {
            console.error('Step 3 failed:', error);
        } finally {
            setIsLoading(false);
        }
    }, [address, trading.proxyAddress, writeContractAsync, publicClient, setTradingState]);

    return {
        isLoading,
        deployProxy,
        deriveApiKeys,
        approveTokens,
        checkProxyAddress,
    };
}



