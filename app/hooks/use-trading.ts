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
import { useAccount, useSignTypedData, usePublicClient } from 'wagmi';
import { type Address } from 'viem';
import { useStore } from '~/stores/useStore';
import { toast } from '~/hooks/use-toast';
import {
    ORDER_DOMAIN,
    NEG_RISK_ORDER_DOMAIN,
    ORDER_TYPES,
    BYTES32_ZERO,
    generateSalt,
    computeBuyAmounts,
    computeSellAmounts,
    serializeOrderPayload,
    COLLATERAL_V2,
    CTF,
    CTF_EXCHANGE,
    NEG_RISK_CTF_EXCHANGE,
    type SignedOrder,
} from '~/services/trading/signing';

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

// CLOB V2 taker fees are charged at match time. For BUY orders, the fee is
// taken in quote collateral, so required collateral is makerAmount + fee.
// From Polymarket docs: fee = C * r * p * (1-p), where C is base size,
// r=feeRate, p=price. Since makerAmount = C*p, this simplifies to:
// fee = makerAmount * r * (1-p).
function estimateBuyFeeRaw(makerAmount: bigint, price: number, feeRateBps: number): bigint {
    if (!Number.isFinite(price) || price <= 0 || price >= 1) return 0n;
    const r = feeRateBps > 0 ? feeRateBps / 10_000 : 0;
    if (r <= 0) return 0n;
    const fee = Math.ceil(Number(makerAmount) * r * (1 - price));
    return fee > 0 ? BigInt(fee) : 0n;
}

// ─── Helper: Map CLOB errors to user-friendly messages ───────────────────────

function mapClobError(raw: string, sigType: 0 | 1 | 2): string {
    const lower = raw.toLowerCase();
    const walletNoun = sigType === 2 ? 'Safe' : 'wallet';
    if (lower.includes('invalid funder') || lower.includes('not the funder')) {
        return `Your ${walletNoun} is not recognised as the funder for this market. Re-run trading setup.`;
    }
    if (
        lower.includes('not_enough_balance') ||
        lower.includes('not enough balance') ||
        lower.includes('insufficient balance') ||
        lower.includes('balance or allowance')
    ) {
        return `Insufficient USDC.e or token balance in your ${walletNoun}. Click Deposit and send funds to your trading wallet, then try again.`;
    }
    if (lower.includes('allowance') || lower.includes('not approved')) {
        return `Token allowance not set on your ${walletNoun}. Re-run token approvals in trading setup (Step 3).`;
    }
    if (sigType === 2) {
        if (lower.includes('sig type') || lower.includes('signature type') || lower.includes('sigtype')) {
            return 'Signature type mismatch — the order was signed with the wrong method. Re-run trading setup.';
        }
        if (lower.includes('nonce') || lower.includes('replay')) {
            return 'Safe nonce conflict. Please try again.';
        }
        if (lower.includes('not whitelisted')) {
            return 'Your Safe is not approved for trading. Please contact support.';
        }
    }
    // Generic fallback — return the raw message as-is.
    return raw;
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
    const { address } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const publicClient = usePublicClient();
    const { trading, setTradingState } = useStore();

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

    // ── Place Order ──────────────────────────────────────────────────────

    const placeOrder = useCallback(async (params: TradeParams): Promise<TradeResult> => {
        if (!address || !trading.apiKeys) {
            throw new Error('Trading not enabled. Please complete setup first.');
        }

        // Funder address = proxy for GNOSIS_SAFE (sigType 2), else the EOA itself.
        const sigType = trading.signatureType;
        const funder = sigType === 2 ? trading.proxyAddress : address;
        if (!funder) {
            throw new Error('Trading not enabled. Please complete setup first.');
        }

        // For Safe (sigType 2): require all three steps completed before allowing orders.
        if (sigType === 2) {
            if (!trading.isProxyDeployed) {
                throw new Error('Safe wallet not deployed. Please complete trading setup (Step 1).');
            }
            if (!trading.isTokensApproved) {
                throw new Error('Token approvals not confirmed. Please complete trading setup (Step 3).');
            }
            if (!trading.isApiEnabled) {
                throw new Error('API keys not derived. Please complete trading setup (Step 2).');
            }
        }

        setIsSubmitting(true);
        try {
            // For sigType=2, tell the CLOB to refresh its internal balance cache
            // before every order. CLOB doesn't auto-monitor Safe wallets; without
            // this call it rejects orders with "balance: 0" even when the Safe is funded.
            if (sigType === 2 && trading.apiKeys) {
                await callTradeApi({
                    action: 'update-balance-allowance',
                    apiKeys: trading.apiKeys,
                    address,
                    sigType: 2,
                    assetType: 'COLLATERAL',
                }).catch((err: unknown) => {
                    console.warn('[placeOrder] CLOB balance refresh failed (non-fatal):', err);
                });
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
            } = params;

            // Determine effective price and size
            let effectivePrice: number;
            let effectiveSize: number;

            if (orderType === 'Limit') {
                effectivePrice = limitPrice;
                effectiveSize = shares;
            } else {
                // Market order: use aggressive price (0.99 for BUY, 0.01 for SELL) as worst-price limit
                if (tradeType === 'BUY') {
                    effectivePrice = 0.99; // Worst-case slippage protection
                    effectiveSize = marketAmount / effectivePrice; // Approximate shares from dollar amount
                } else {
                    effectivePrice = 0.01; // Worst-case slippage protection
                    effectiveSize = marketAmount; // SELL by share count
                }
            }

            if (effectiveSize <= 0 || effectivePrice <= 0 || effectivePrice >= 1) {
                throw new Error('Invalid order parameters');
            }

            // Get fee rate for this token. v2 removed feeRateBps from the order
            // struct entirely — fees are applied server-side per market config.

            // Build the order struct
            const sideNum = tradeType === 'BUY' ? 0 : 1;
            const isMarket = orderType !== 'Limit';
            let { makerAmount, takerAmount } = sideNum === 0
                ? computeBuyAmounts(effectiveSize, effectivePrice, { isMarket })
                : computeSellAmounts(effectiveSize, effectivePrice, { isMarket });

            // Market BUY should treat entered dollar amount as all-in spend.
            // CLOB enforces collateral >= makerAmount + taker fee, so reduce
            // maker side by fee headroom before signing/posting.
            let buyFeeRateBps = 0;
            if (sideNum === 0) {
                buyFeeRateBps = await getFeeRate(tokenId);
                if (isMarket) {
                    const quoteBudget = Number.isFinite(marketAmount) ? marketAmount : 0;
                    const feeMultiplier = 1 + (buyFeeRateBps / 10_000) * (1 - effectivePrice);
                    // Extra 0.5% guardrail: CLOB can apply fee rounding and
                    // rejects when `order amount` exceeds balance by tiny dust.
                    // This keeps FOK market BUYs safely under budget even if
                    // fee-rate fetch is stale or momentarily unavailable.
                    const safetyMultiplier = 0.995;
                    const makerBudget = Math.floor((quoteBudget / feeMultiplier) * safetyMultiplier * 100) / 100; // 2dp budget for market BUY
                    if (makerBudget <= 0) {
                        throw new Error('Order amount is too small after fee reserve. Increase amount and try again.');
                    }

                    // CLOB market BUY minimum is effectively $1 maker collateral.
                    // If fee reserve would push maker below $1, block with a
                    // clear message instead of silently placing a sub-$1 order.
                    if (makerBudget < 1) {
                        const minAllIn = Math.ceil((feeMultiplier / safetyMultiplier) * 100) / 100;
                        throw new Error(
                            `Minimum market BUY is $1.00 collateral. Increase amount to at least $${minAllIn.toFixed(2)} to cover fees.`,
                        );
                    }

                    const feeAwareSize = makerBudget / effectivePrice;
                    const recomputed = computeBuyAmounts(feeAwareSize, effectivePrice, { isMarket });
                    makerAmount = recomputed.makerAmount;
                    takerAmount = recomputed.takerAmount;
                }
            }

            // ── Pre-flight: verify the funder has enough balance + allowance ─
            // The CLOB returns an opaque "INVALID_ORDER_NOT_ENOUGH_BALANCE" for
            // both balance and allowance failures. Doing the read locally lets
            // us tell the user exactly what's wrong before they sign.
            if (publicClient) {
                const exchange = negRisk ? NEG_RISK_CTF_EXCHANGE : CTF_EXCHANGE;
                try {
                    if (sideNum === 0) {
                        // BUY: funder pays pUSD (V2 collateral; V2 abandoned USDC.e).
                        // blockTag:'latest' bypasses any RPC-layer cache so we
                        // don't silently pass a preflight on a stale balance.
                        const [balance, allowance] = await Promise.all([
                            publicClient.readContract({
                                address: COLLATERAL_V2,
                                abi: [{ name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] }] as const,
                                functionName: 'balanceOf',
                                args: [funder as Address],
                                blockTag: 'latest',
                            }) as Promise<bigint>,
                            publicClient.readContract({
                                address: COLLATERAL_V2,
                                abi: [{ name: 'allowance', type: 'function', stateMutability: 'view', inputs: [{ name: 'o', type: 'address' }, { name: 's', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] }] as const,
                                functionName: 'allowance',
                                args: [funder as Address, exchange],
                                blockTag: 'latest',
                            }) as Promise<bigint>,
                        ]);
                        const feeRaw = estimateBuyFeeRaw(makerAmount, effectivePrice, buyFeeRateBps);
                        const totalRequired = makerAmount + feeRaw;
                        if (balance < totalRequired) {
                            const need = Number(totalRequired) / 1e6;
                            const have = Number(balance) / 1e6;
                            throw new Error(
                                `Insufficient pUSD in your ${sigType === 2 ? 'Safe' : 'wallet'}: need $${need.toFixed(2)} (includes fees), have $${have.toFixed(2)}. Polymarket V2 uses pUSD (not USDC.e).`,
                            );
                        }
                        if (allowance < totalRequired) {
                            throw new Error(
                                `pUSD allowance on your ${sigType === 2 ? 'Safe' : 'wallet'} is below required spend (includes fees). Re-run trading setup (Step 3).`,
                            );
                        }
                    } else {
                        // SELL: funder needs outcome-token balance + CTF approval to exchange
                        const [ctfBalance, isApproved] = await Promise.all([
                            publicClient.readContract({
                                address: CTF,
                                abi: [{ name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }, { name: 'id', type: 'uint256' }], outputs: [{ name: '', type: 'uint256' }] }] as const,
                                functionName: 'balanceOf',
                                args: [funder as Address, BigInt(tokenId)],
                            }) as Promise<bigint>,
                            publicClient.readContract({
                                address: CTF,
                                abi: [{ name: 'isApprovedForAll', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }, { name: 'o', type: 'address' }], outputs: [{ name: '', type: 'bool' }] }] as const,
                                functionName: 'isApprovedForAll',
                                args: [funder as Address, exchange],
                            }) as Promise<boolean>,
                        ]);
                        if (ctfBalance < makerAmount) {
                            throw new Error(
                                `You don't hold enough ${side} shares in your ${sigType === 2 ? 'Safe' : 'wallet'} to sell this size.`,
                            );
                        }
                        if (!isApproved) {
                            throw new Error(
                                `Outcome-token approval not set on your ${sigType === 2 ? 'Safe' : 'wallet'}. Re-run trading setup (Step 3).`,
                            );
                        }
                    }
                } catch (preflightErr: any) {
                    // Re-throw friendly errors as-is; let unrelated read errors fall through.
                    if (preflightErr?.message && (
                        preflightErr.message.includes('Insufficient') ||
                        preflightErr.message.includes('allowance') ||
                        preflightErr.message.includes('approval') ||
                        preflightErr.message.includes("don't hold enough")
                    )) {
                        throw preflightErr;
                    }
                    console.warn('[placeOrder] preflight read failed, continuing:', preflightErr);
                }
            }

            const expiration = expirationSeconds > 0
                ? BigInt(Math.floor(Date.now() / 1000) + 60 + expirationSeconds) // +60s security threshold
                : 0n;
            const taker = '0x0000000000000000000000000000000000000000' as Address;

            // v2 EIP-712 message — no taker/expiration/nonce/feeRateBps; adds
            // timestamp (ms epoch), metadata, builder. taker/expiration are
            // still sent in the JSON payload for backwards compat.
            const orderStruct = {
                salt: generateSalt(),
                maker: funder as Address,               // Funder (proxy for sigType 2, EOA for sigType 0)
                signer: address as Address,             // EOA that signs
                tokenId: BigInt(tokenId),
                makerAmount,
                takerAmount,
                side: sideNum,
                signatureType: sigType,
                timestamp: BigInt(Date.now()),
                metadata: BYTES32_ZERO,
                builder: BYTES32_ZERO,
            };

            // Choose domain based on neg risk
            const domain = negRisk ? NEG_RISK_ORDER_DOMAIN : ORDER_DOMAIN;

            if (typeof window !== 'undefined') {
                // Useful during development – drop if too noisy.
                console.log('[placeOrder] signing order', {
                    domain,
                    sigType,
                    funder,
                    signer: address,
                    negRisk,
                    orderType,
                    tradeType,
                    side,
                    effectivePrice,
                    effectiveSize,
                    orderStruct: {
                        ...orderStruct,
                        salt: orderStruct.salt.toString(),
                        tokenId: orderStruct.tokenId.toString(),
                        makerAmount: orderStruct.makerAmount.toString(),
                        takerAmount: orderStruct.takerAmount.toString(),
                        timestamp: orderStruct.timestamp.toString(),
                    },
                });
            }

            // Sign the order via wagmi (prompts MetaMask)
            const signature = await signTypedDataAsync({
                domain: { ...domain },
                types: ORDER_TYPES,
                primaryType: 'Order',
                message: orderStruct,
            });

            // Map order type
            let clobOrderType: string;
            if (orderType === 'Market') {
                clobOrderType = 'FOK'; // Fill-or-kill for market orders
            } else if (expirationSeconds > 0) {
                clobOrderType = 'GTD'; // Good-til-date if has expiration
            } else {
                clobOrderType = 'GTC'; // Good-til-cancelled for limit orders
            }

            // Build the signed order payload to post — adds taker + expiration
            // back in for the JSON wire payload (per `orderToJsonV2`).
            const signedOrder: SignedOrder = {
                order: serializeOrderPayload({ ...orderStruct, taker, expiration }),
                signature,
                owner: trading.apiKeys.apiKey, // API key UUID, not funder address
                orderType: clobOrderType,
            };

            if (typeof window !== 'undefined') {
                console.log('[placeOrder] posting signed order', signedOrder);
            }

            // POST through our server proxy
            const result = await callTradeApi({
                action: 'post-order',
                apiKeys: trading.apiKeys,
                address,
                signedOrder,
            });

            const tradeResult: TradeResult = {
                success: result.success !== false,
                orderID: result.orderID,
                status: result.status,
                errorMsg: result.errorMsg,
            };

            if (tradeResult.success) {
                toast({
                    title: "Order Placed",
                    description: `${tradeType} ${side} — ${tradeResult.status === 'matched' ? 'Matched!' : tradeResult.status === 'live' ? 'Resting on book' : tradeResult.status || 'Submitted'}`,
                });

                // Start heartbeat if we have resting orders
                if (tradeResult.status === 'live') {
                    startHeartbeat();
                }
            } else {
                toast({
                    title: "Order Failed",
                    description: tradeResult.errorMsg || 'Unknown error',
                    variant: "destructive",
                });
            }

            return tradeResult;
        } catch (error: any) {
            const rawMsg = error?.shortMessage || error?.message || 'Order failed';
            const msg = mapClobError(rawMsg, trading.signatureType);

            // If CLOB rejects with a balance/allowance error but our local
            // preflight passed, we surface diagnostics but DO NOT clear the
            // setup flags. Clearing them here causes a modal-loop where each
            // retry re-opens Enable Trading and blocks normal order retries.
            const rawLower = rawMsg.toLowerCase();
            const isClobBalanceErr =
                rawLower.includes('not_enough_balance') ||
                rawLower.includes('not enough balance') ||
                rawLower.includes('insufficient balance') ||
                rawLower.includes('balance or allowance');
            if (isClobBalanceErr && trading.signatureType === 2) {
                console.warn(
                    '[placeOrder] CLOB balance/allowance error despite preflight pass — ' +
                    'possible CLOB-side funder mismatch or stale CLOB wallet context. ' +
                    'Leaving setup state untouched to avoid modal loop.',
                    { proxyAddress: trading.proxyAddress },
                );
            }

            // If we know approvals are missing, clear the stale local flag so
            // Gate 3 re-opens Enable Trading on the next trade attempt.
            const isApprovalErr =
                rawLower.includes('allowance not set') ||
                rawLower.includes('not approved') ||
                rawLower.includes('approval not set') ||
                rawLower.includes('re-run trading setup (step 3)') ||
                rawLower.includes('complete trading setup (step 3)');
            if (isApprovalErr && trading.isTokensApproved) {
                setTradingState('isTokensApproved', false);
            }

            toast({
                title: "Trade Error",
                description: msg,
                variant: "destructive",
            });
            throw new Error(msg);
        } finally {
            setIsSubmitting(false);
        }
    }, [address, trading, signTypedDataAsync, getFeeRate, publicClient, setTradingState]);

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

    const stopHeartbeat = useCallback(() => {
        if (heartbeatRef.current) {
            clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
            heartbeatIdRef.current = '';
        }
    }, []);

    // Cleanup heartbeat on unmount
    useEffect(() => {
        return () => stopHeartbeat();
    }, [stopHeartbeat]);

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
