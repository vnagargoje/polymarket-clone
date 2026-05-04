/**
 * useTrading — Hook for executing trades against the Polymarket CLOB.
 * 
 * Flow:
 *  1. Build order struct from user inputs
 *  2. Sign the order EIP-712 via wagmi (browser wallet prompt)
 *  3. POST signed order through our server proxy (/api/trade)
 *  4. Manage heartbeat for open orders
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useAccount, useSignTypedData, useSwitchChain, usePublicClient, useWriteContract, useBalance } from 'wagmi';
import { type Address, getAddress, maxUint256 } from 'viem';
import { polygon } from 'viem/chains';
import { useStore } from '~/stores/useStore';
import { toast } from '~/hooks/use-toast';
import {
    ORDER_DOMAIN,
    NEG_RISK_ORDER_DOMAIN,
    ORDER_TYPES,
    USDC_E,
    PUSD,
    COLLATERAL_ONRAMP,
    generateSalt,
    computeBuyAmounts,
    computeSellAmounts,
    serializeOrderPayload,
    type SignedOrder,
} from '~/services/trading/signing';

// ─── Minimal ABIs ────────────────────────────────────────────────────────────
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
    {
        name: 'balanceOf', type: 'function', stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
] as const;

const ONRAMP_ABI = [
    {
        name: 'wrap', type: 'function', stateMutability: 'nonpayable',
        inputs: [
            { name: '_asset', type: 'address' },
            { name: '_receiver', type: 'address' },
            { name: '_amount', type: 'uint256' }
        ],
        outputs: [],
    },
] as const;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TradeParams {
    tokenId: string;
    side: 'YES' | 'NO';
    tradeType: 'BUY' | 'SELL';
    orderType: 'Limit' | 'Market';
    /** For Limit orders: number of shares */
    shares?: number;
    /** For Limit orders: price per share (0-1) */
    limitPrice?: number;
    /** For Market orders: dollar amount to spend (BUY) or shares to sell (SELL) */
    marketAmount?: number;
    /** Whether this is a neg-risk (multi-outcome) market */
    negRisk?: boolean;
    /** Market tick size */
    tickSize?: string;
    /** Expiration in seconds from now (0 = no expiration) */
    expirationSeconds?: number;
    /** Market condition ID for neg-risk metadata */
    conditionId?: string;
    /** Optional: specify a custom exchange address (overrides defaults) */
    exchangeAddress?: Address;
}

export interface TradeResult {
    success: boolean;
    orderID?: string;
    status?: string;
    errorMsg?: string;
}

interface OpenOrder {
    id: string;
    status: string;
    market: string;
    asset_id: string;
    side: string;
    original_size: string;
    size_matched: string;
    price: string;
    outcome: string;
    order_type: string;
    created_at: string;
}

// ─── Helper: Call our server proxy ───────────────────────────────────────────

async function callTradeApi(body: Record<string, any>): Promise<any> {
    const res = await fetch('/api/trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok && !data.success) {
        // Force full object expansion in DevTools and include a text dump.
        console.error(
            `[callTradeApi] CLOB error (status ${res.status}) action=${body.action} — ${JSON.stringify(data)}`,
        );
        console.error('[callTradeApi] CLOB error response (object)', data);
        throw new Error(data.errorMsg || data.error || `Trade API error: ${res.status}`);
    }
    return data;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useTrading() {
    const { address, chain } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const { switchChainAsync } = useSwitchChain();
    const { writeContractAsync } = useWriteContract();
    const publicClient = usePublicClient();
    const { trading } = useStore();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
    const [isLoadingOrders, setIsLoadingOrders] = useState(false);

    // Heartbeat management
    const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const heartbeatIdRef = useRef<string>('');

    // ── Fee rate cache ────────────────────────────────────────────────────

    const getFeeRate = useCallback(async (tokenId: string): Promise<number> => {
        try {
            const data = await callTradeApi({
                action: 'get-fee-rate',
                apiKeys: trading.apiKeys,
                address,
                tokenId,
            });
            // CLOB /fee-rate returns { base_fee: number } in bps (per @polymarket/clob-client).
            const bps = Number(
                data.base_fee ?? data.fee_rate_bps ?? data.feeRateBps,
            );
            if (!Number.isFinite(bps)) {
                console.warn('[getFeeRate] unexpected response shape, defaulting to 0:', data);
                return 0;
            }
            return bps;
        } catch (err) {
            console.warn('[getFeeRate] error, defaulting to 0:', err);
            return 0;
        }
    }, [trading.apiKeys, address]);

    // ── Heartbeat ────────────────────────────────────────────────────────

    const stopHeartbeat = useCallback(() => {
        if (heartbeatRef.current) {
            clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
            heartbeatIdRef.current = '';
        }
    }, []);

    const startHeartbeat = useCallback(() => {
        if (heartbeatRef.current) return; // Already running
        if (!address || !trading.apiKeys) return;

        heartbeatRef.current = setInterval(async () => {
            try {
                const data = await callTradeApi({
                    action: 'heartbeat',
                    apiKeys: trading.apiKeys,
                    address,
                    heartbeatId: heartbeatIdRef.current,
                });
                if (data.heartbeat_id) {
                    heartbeatIdRef.current = data.heartbeat_id;
                }
            } catch {
                // Heartbeat failed — orders may be cancelled by the server
            }
        }, 5000);
    }, [address, trading.apiKeys]);

    // Cleanup heartbeat on unmount
    useEffect(() => {
        return () => stopHeartbeat();
    }, [stopHeartbeat]);

    // ── Place Order ──────────────────────────────────────────────────────

    const placeOrder = useCallback(async (params: TradeParams): Promise<TradeResult> => {
        if (!address || !trading.apiKeys) {
            throw new Error('Trading not enabled. Please complete setup first.');
        }

        const sigType = trading.signatureType;
        // sigType 1 = POLY_PROXY, sigType 2 = POLY_GNOSIS_SAFE — both use a proxy as maker/funder
        const funder = (sigType === 1 || sigType === 2) ? (trading.proxyAddress ?? address) : address;
        console.log(`[DIAGNOSTIC] sigType: ${sigType}, funder: ${funder}, address: ${address}`);
        if (!funder) {
            throw new Error('Trading not enabled. Please complete setup first.');
        }

        setIsSubmitting(true);
        try {
            if (chain?.id !== 137) {
                console.log('[useTrading] Wrong network detected, prompting switch to Polygon...');
                try {
                    switchChainAsync({ chainId: 137 });
                    return { success: false, errorMsg: 'Please switch your wallet to Polygon and try again.' };
                } catch (err) {
                    console.error('[useTrading] failed to switch chain:', err);
                    return { success: false, errorMsg: 'Wrong network. Please switch to Polygon manually.' };
                }
            }

            const {
                tokenId,
                side,
                tradeType,
                orderType,
                shares = 0,
                limitPrice = 0,
                marketAmount = 0,
                negRisk = false,
                expirationSeconds = 0,
                exchangeAddress,
            } = params;

            const sideNum = tradeType === 'BUY' ? 0 : 1;

            // Dynamic Pricing: For market orders, use aggressive price for execution
            let effectivePrice = limitPrice;
            if (orderType === 'Market') {
                effectivePrice = tradeType === 'BUY' ? 0.99 : 0.01;
            } else if (!effectivePrice) {
                effectivePrice = 0.5; // Fallback
            }

            const effectiveSize = orderType === 'Limit' ? shares : (marketAmount / effectivePrice);

            const isMarket = orderType !== 'Limit';
            const { makerAmount, takerAmount } = sideNum === 0
                ? computeBuyAmounts(effectiveSize, effectivePrice, { isMarket })
                : computeSellAmounts(effectiveSize, effectivePrice, { isMarket });


            const metadataFields = {
                timestamp: BigInt(Date.now()), // V2 Surrogate usually requires milliseconds
                metadata: (negRisk && params.conditionId)
                    ? (params.conditionId.startsWith('0x') ? params.conditionId.padEnd(66, '0') : `0x${params.conditionId}`.padEnd(66, '0')) as `0x${string}`
                    : '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
                builder: '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
            };

            // Dynamic Fee Fetching
            // const feeRateBps = await getFeeRate(tokenId);

            // Dynamic Domain Selection
            let domain = negRisk ? NEG_RISK_ORDER_DOMAIN : ORDER_DOMAIN;
            if (exchangeAddress) {
                domain = {
                    ...domain,
                    verifyingContract: exchangeAddress,
                };
            }

            let clobOrderType: string;
            let expiration: bigint;

            if (orderType === 'Market') {
                clobOrderType = 'FOK';
                expiration = 0n;
            } else if (expirationSeconds > 0) {
                clobOrderType = 'GTD';
                expiration = BigInt(Math.floor(Date.now() / 1000) + expirationSeconds);
            } else {
                clobOrderType = 'GTC';
                expiration = 0n;
            }



            // ─── Always Wrap pUSD Before Placing Order ────────────────────────────
            // The Polymarket CLOB uses an off-chain indexed balance. A fresh on-chain
            // wrap event is required to signal the CLOB indexer that funds are ready.
            // We ALWAYS wrap exactly makerAmount of USDC.e → pUSD before every BUY.
            if (tradeType === 'BUY' && publicClient) {
                const owner = address as Address;
                const maker = getAddress(funder as string) as Address;

                console.log(`[DIAGNOSTIC] Trading with Maker: ${maker}`);
                console.log(`[DIAGNOSTIC] Will wrap exactly: ${makerAmount.toString()} (makerAmount)`);

                toast({ title: 'Preparing collateral', description: 'Converting USDC.e to pUSD for your trade...' });

                // 1. Check USDC.e Balance
                const usdcBalance = await publicClient.readContract({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'balanceOf',
                    args: [owner],
                }) as bigint;
                console.log(`[DIAGNOSTIC] USDC.e Balance: ${usdcBalance.toString()}`);

                if (usdcBalance < makerAmount) {
                    throw new Error(`Insufficient USDC.e: Need $${Number(makerAmount) / 1e6}, have $${Number(usdcBalance) / 1e6}`);
                }

                // 2. Ensure USDC.e Allowance for Onramp
                const onrampAllowance = await publicClient.readContract({
                    address: USDC_E, abi: ERC20_ABI, functionName: 'allowance',
                    args: [owner, COLLATERAL_ONRAMP],
                }) as bigint;

                if (onrampAllowance < makerAmount) {
                    console.log('[DIAGNOSTIC] Approving USDC.e for Onramp...');
                    const approveHash = await writeContractAsync({
                        address: USDC_E, abi: ERC20_ABI, functionName: 'approve',
                        args: [COLLATERAL_ONRAMP, maxUint256],
                    });
                    await publicClient.waitForTransactionReceipt({ hash: approveHash });
                    console.log('[DIAGNOSTIC] USDC.e Approval Confirmed');
                }

                // 3. Wrap USDC.e → pUSD (always, to trigger the CLOB indexer)
                console.log(`[DIAGNOSTIC] Wrapping ${makerAmount.toString()} USDC.e → pUSD for maker: ${maker}`);
                const wrapHash = await writeContractAsync({
                    address: COLLATERAL_ONRAMP, abi: ONRAMP_ABI, functionName: 'wrap',
                    args: [USDC_E, maker, makerAmount],
                });
                await publicClient.waitForTransactionReceipt({ hash: wrapHash });
                console.log('[DIAGNOSTIC] Wrap confirmed. Waiting for CLOB indexer...');

                // 4. Ensure pUSD Allowance for V2 Exchange
                const spender = domain.verifyingContract as Address;
                const pusdAllowance = await publicClient.readContract({
                    address: PUSD, abi: ERC20_ABI, functionName: 'allowance',
                    args: [maker, spender],
                }) as bigint;
                if (pusdAllowance < makerAmount) {
                    const allowanceHash = await writeContractAsync({
                        address: PUSD, abi: ERC20_ABI, functionName: 'approve',
                        args: [spender, maxUint256],
                    });
                    await publicClient.waitForTransactionReceipt({ hash: allowanceHash });
                    console.log('[DIAGNOSTIC] pUSD Exchange Allowance Set');
                }

                // 5. Wait for CLOB indexer to pick up the wrap event
                await new Promise(resolve => setTimeout(resolve, 4000));
                console.log('[DIAGNOSTIC] CLOB indexer wait complete. Placing order...');
            }

            let wrapPromise: Promise<any> = Promise.resolve();

            const orderStruct = {
                salt: generateSalt(),
                maker: getAddress(funder as string) as Address,
                signer: getAddress(address as string) as Address,
                tokenId: BigInt(tokenId),
                makerAmount,
                takerAmount,
                side: sideNum,
                signatureType: sigType,
                ...metadataFields,
            };

            // Start signing prompt immediately
            const signaturePromise = signTypedDataAsync({
                domain: { ...domain },
                types: ORDER_TYPES,
                primaryType: 'Order',
                message: orderStruct,
            });

            // Wait for BOTH the signature and the wrap transaction
            const [signature, _wrapReceipt] = await Promise.all([
                signaturePromise,
                wrapPromise,
            ]);

            const signedOrder: SignedOrder = {
                order: serializeOrderPayload(orderStruct, signature, expiration),
                signature,
                owner: trading.apiKeys.apiKey,
                orderType: clobOrderType,
            };

            const result = await callTradeApi({
                action: 'post-order',
                apiKeys: trading.apiKeys,
                address,
                signedOrder,
            });
            return { success: true, orderID: result.orderID, status: result.status };
        } catch (error: any) {
            const msg = error?.shortMessage || error?.message || 'Order failed';
            console.error('[placeOrder] error:', error);
            toast({
                title: "Trade Error",
                description: msg,
                variant: "destructive",
            });
            return { success: false, errorMsg: msg };
        } finally {
            setIsSubmitting(false);
        }
    }, [address, chain, signTypedDataAsync, switchChainAsync, trading, startHeartbeat, getFeeRate]);

    // ── Cancel Order ─────────────────────────────────────────────────────

    const cancelOrder = useCallback(async (orderId: string) => {
        if (!address || !trading.apiKeys) return;
        try {
            const result = await callTradeApi({
                action: 'cancel-order',
                apiKeys: trading.apiKeys,
                address,
                orderId,
            });
            toast({ title: "Order Cancelled", description: `Order ${orderId.slice(0, 10)}... cancelled` });
            return result;
        } catch (error: any) {
            toast({ title: "Cancel Failed", description: error.message, variant: "destructive" });
            throw error;
        }
    }, [address, trading.apiKeys]);

    const cancelAllOrders = useCallback(async () => {
        if (!address || !trading.apiKeys) return;
        try {
            const result = await callTradeApi({
                action: 'cancel-all',
                apiKeys: trading.apiKeys,
                address,
            });
            toast({ title: "All Orders Cancelled" });
            stopHeartbeat();
            return result;
        } catch (error: any) {
            toast({ title: "Cancel Failed", description: error.message, variant: "destructive" });
            throw error;
        }
    }, [address, trading.apiKeys]);

    // ── Fetch Open Orders ────────────────────────────────────────────────

    const fetchOpenOrders = useCallback(async () => {
        if (!address || !trading.apiKeys) return [];
        setIsLoadingOrders(true);
        try {
            const data = await callTradeApi({
                action: 'get-open-orders',
                apiKeys: trading.apiKeys,
                address,
            });
            const orders = Array.isArray(data) ? data : (data.orders || []);
            setOpenOrders(orders);
            return orders;
        } catch {
            return [];
        } finally {
            setIsLoadingOrders(false);
        }
    }, [address, trading.apiKeys]);

    // ── Fetch Trade History ─────────────────────────────────────────────

    const fetchTrades = useCallback(async () => {
        if (!address || !trading.apiKeys) return [];
        try {
            const data = await callTradeApi({
                action: 'get-trades',
                apiKeys: trading.apiKeys,
                address,
            });
            return Array.isArray(data) ? data : (data.trades || []);
        } catch {
            return [];
        }
    }, [address, trading.apiKeys]);

    // ── Heartbeat ────────────────────────────────────────────────────────
    // ── Trading readiness check ──────────────────────────────────────────

    const isTradingReady = !!(
        address &&
        trading.isTermsAccepted &&
        trading.isProxyDeployed &&
        trading.isApiEnabled &&
        trading.isTokensApproved &&
        trading.apiKeys &&
        trading.proxyAddress
    );

    return {
        placeOrder,
        cancelOrder,
        cancelAllOrders,
        fetchOpenOrders,
        fetchTrades,
        startHeartbeat,
        stopHeartbeat,
        isSubmitting,
        openOrders,
        isLoadingOrders,
        isTradingReady,
    };
}
