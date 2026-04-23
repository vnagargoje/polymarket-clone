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

    /**
     * Option A (EOA-only): the user's MetaMask EOA is always the funder.
     * We still hit `/data/proxy?address=…` purely to log/inform the user if a
     * polymarket.com proxy exists with funds elsewhere, but we always pin
     * sigType=0, proxyAddress=EOA. No proxy deployment is attempted from our
     * app; any pre-existing Safe funds remain on polymarket.com and are not
     * accessible via this flow.
     */
    const checkProxyAddress = useCallback(async () => {
        if (!address) return null;
        try {
            const response = await axios.get(`${CLOB_API_URL}/data/proxy?address=${address}`);
            const proxy: string | undefined = response.data?.proxy;
            if (proxy && /^0x[0-9a-fA-F]{40}$/.test(proxy)) {
                // User has a polymarket.com Safe — log for visibility, but we
                // still trade from the EOA under Option A.
                console.info('[enable-trading] detected polymarket.com proxy (not used in EOA mode):', proxy);
            }
        } catch {
            // 404 is expected for fresh wallets.
        }
        setTradingState('proxyAddress', address);
        setTradingState('signatureType', 0);
        setTradingState('isProxyDeployed', true);
        return address;
    }, [address, setTradingState]);

    useEffect(() => {
        if (address) {
            checkProxyAddress();
        }
    }, [address, checkProxyAddress]);

    /**
     * Kept for modal compat: re-detects wallet type (no on-chain deploy).
     * Polymarket Safe proxies are provisioned via polymarket.com onboarding,
     * so there is nothing to sign or send from here.
     */
    const deployProxy = useCallback(async () => {
        if (!address) return;
        setIsLoading(true);
        try {
            await checkProxyAddress();
        } finally {
            setIsLoading(false);
        }
    }, [address, checkProxyAddress]);

    /**
     * Fetch existing CLOB API credentials (GET /auth/derive-api-key) — the
     * typical path for returning users. Falls back to POST /auth/api-key to
     * create a new key pair if none exists. Only flips isApiEnabled after the
     * server confirms credentials.
     */
    const deriveApiKeys = useCallback(async () => {
        if (!address) return;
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
     * Grant the four allowances required by Polymarket CLOB (EOA path):
     *   1. USDC.approve(CTF_EXCHANGE, MAX)
     *   2. USDC.approve(NEG_RISK_CTF_EXCHANGE, MAX)
     *   3. CTF.setApprovalForAll(CTF_EXCHANGE, true)
     *   4. CTF.setApprovalForAll(NEG_RISK_CTF_EXCHANGE, true)
     *
     * We pre-check current allowance/approval and skip any that are already
     * granted so repeat users don't pay extra gas. User pays their own MATIC.
     */
    const approveTokens = useCallback(async () => {
        if (!address || !publicClient) return;
        setIsLoading(true);
        try {
            const owner = address as Address;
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

            const txs: Array<Promise<`0x${string}`>> = [];
            if (usdcAllowCtf < THRESHOLD) {
                txs.push(writeContractAsync({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'approve',
                    args: [CTF_EXCHANGE, maxUint256],
                }));
            }
            if (usdcAllowNeg < THRESHOLD) {
                txs.push(writeContractAsync({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'approve',
                    args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
                }));
            }
            if (!ctfApprCtf) {
                txs.push(writeContractAsync({
                    address: CTF, abi: ERC1155_ABI, functionName: 'setApprovalForAll',
                    args: [CTF_EXCHANGE, true],
                }));
            }
            if (!ctfApprNeg) {
                txs.push(writeContractAsync({
                    address: CTF, abi: ERC1155_ABI, functionName: 'setApprovalForAll',
                    args: [NEG_RISK_CTF_EXCHANGE, true],
                }));
            }

            // Submit sequentially so the wallet prompts one-by-one instead of
            // batching multiple confirmations (wagmi-level UX).
            for (const p of txs) {
                const hash = await p;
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



