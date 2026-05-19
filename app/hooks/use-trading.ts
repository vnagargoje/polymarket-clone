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
    POLY1271_TYPED_DATA_SIGN_TYPES,
    buildPoly1271Signature,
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
    /** Optional condition id (kept for market call-site compatibility) */
    conditionId?: string;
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

function mapClobError(raw: string, sigType: 0 | 2 | 3): string {
    const lower = raw.toLowerCase();
    const walletNoun = sigType === 2 ? 'hosted wallet' : sigType === 3 ? 'deposit wallet' : 'wallet';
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

async function callTradeApi(
    body: Record<string, any>,
    opts?: { retries?: number; retryDelayMs?: number },
): Promise<any> {
    const retryableActions = new Set([
        'get-fee-rate',
        'get-open-orders',
        'get-trades',
        'heartbeat',
        'update-balance-allowance',
    ]);
    const retries = opts?.retries ?? (retryableActions.has(body.action) ? 2 : 0);
    const retryDelayMs = opts?.retryDelayMs ?? 350;

    let attempt = 0;
    while (true) {
        try {
            const res = await fetch('/api/trade', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok && !data.success) {
                const shouldRetry = (res.status === 429 || res.status >= 500) && attempt < retries;
                if (shouldRetry) {
                    attempt += 1;
                    await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
                    continue;
                }

                // Force full object expansion in DevTools and include a text dump.
                console.error(
                    `[callTradeApi] CLOB error (status ${res.status}) action=${body.action} — ${JSON.stringify(data)}`,
                );
                console.error('[callTradeApi] CLOB error response (object)', data);
                throw new Error(data.errorMsg || data.error || `Trade API error: ${res.status}`);
            }
            return data;
        } catch (err) {
            // Network/transient fetch errors can happen during wallet popups or weak connection.
            if (attempt < retries) {
                attempt += 1;
                await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
                continue;
            }
            throw err;
        }
    }
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useTrading() {
    const { address } = useAccount();
    const { signTypedDataAsync } = useSignTypedData();
    const publicClient = usePublicClient();
    const { trading, setTradingState } = useStore();
    const funderAddress = (trading.signatureType === 2 || trading.signatureType === 3)
        ? trading.proxyAddress
        : address;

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
                address,  // L2 POLY_ADDRESS = EOA (owner of API keys)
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

        // v2 API keys are bound to the signer EOA. If persisted keys were
        // created by another wallet, posting will fail with signer/API-key mismatch.
        if (
            trading.ownerAddress &&
            trading.ownerAddress.toLowerCase() !== address.toLowerCase()
        ) {
            setTradingState('apiKeys', null);
            setTradingState('isApiEnabled', false);
            throw new Error('Connected wallet changed. Re-run trading setup (Step 2) to derive API keys for this address.');
        }

        if (trading.nextRequiredAction && trading.nextRequiredAction !== 'none') {
            if (trading.nextRequiredAction === 'deposit_funds') {
                throw new Error('Trading wallet is registered but not funded yet. Open Deposit and add pUSD before placing an order.');
            }
            if (trading.nextRequiredAction === 'enable_api') {
                throw new Error('Trading API is not enabled. Complete Step 3 to derive API keys.');
            }
            if (trading.nextRequiredAction === 'approve_tokens') {
                throw new Error('Token approvals are missing. Complete Step 4 before placing an order.');
            }
        }

        // Funder address = hosted deposit wallet (sigType 2 or 3), else the EOA itself.
        const sigType = trading.signatureType;
        const funder = (sigType === 2 || sigType === 3) ? trading.proxyAddress : address;
        if (!funder) {
            throw new Error('Trading not enabled. Please complete setup first.');
        }

        // For hosted wallet (sigType 2) or deposit wallet (sigType 3): require all three setup steps.
        if (sigType === 2 || sigType === 3) {
            if (!trading.isProxyDeployed) {
                throw new Error('Hosted wallet not linked. Please complete trading setup (Step 1).');
            }
            if (!trading.isTokensApproved) {
                throw new Error('Token approvals not confirmed. Please complete trading setup (Step 3).');
            }
            if (!trading.isApiEnabled) {
                throw new Error('API keys not derived. Please complete trading setup (Step 2).');
            }
        }

        setIsSubmitting(true);
        setTradingState('onboardingStatus', 'trading');
        try {
            // For hosted wallet (sigType=2) or deposit wallet (sigType=3): tell the CLOB to
            // refresh its internal balance cache before every order. Without this call it
            // rejects orders with "balance: 0" even when the wallet is funded.
            if ((sigType === 2 || sigType === 3) && trading.apiKeys) {
                const assetType = params.tradeType === 'SELL' ? 'CONDITIONAL' : 'COLLATERAL';
                const tokenId = params.tradeType === 'SELL' ? params.tokenId : undefined;

                await callTradeApi({
                    action: 'update-balance-allowance',
                    apiKeys: trading.apiKeys,
                    address,  // L2 POLY_ADDRESS = EOA (owner of API keys)
                    sigType: sigType,
                    assetType,
                    tokenId,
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
                    effectiveSize = shares; // SELL by share count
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

            // Market BUY treats entered dollars as all-in spend (fees included).
            // CLOB also enforces a hard minimum maker amount of $1.00 for
            // marketable BUY orders, so clamp maker to >= $1.00.
            let buyFeeRateBps = 0;
            if (sideNum === 0) {
                buyFeeRateBps = await getFeeRate(tokenId);
                if (isMarket) {
                    const quoteBudget = Number.isFinite(marketAmount) ? marketAmount : 0;
                    // Keep a hard $1 all-in minimum for market BUY orders.
                    const totalBudget = Math.floor(quoteBudget * 100) / 100;
                    if (totalBudget < 1) {
                        throw new Error('Minimum market BUY is $1.00 total (including fees).');
                    }

                    const feeRate = buyFeeRateBps > 0 ? buyFeeRateBps / 10_000 : 0;
                    const feeMultiplier = feeRate > 0
                        ? (1 + feeRate * (1 - effectivePrice))
                        : 1;
                    // Use ceil so tiny fee headroom doesn't round maker below
                    // CLOB's $1.00 market-BUY maker minimum.
                    const makerBudget = Math.max(1, Math.ceil((totalBudget / feeMultiplier) * 100) / 100);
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
                                `Insufficient pUSD in your ${sigType === 2 ? 'hosted wallet' : 'wallet'}: need $${need.toFixed(2)} (includes fees), have $${have.toFixed(2)}. Polymarket V2 uses pUSD (not USDC.e).`,
                            );
                        }
                        if (allowance < totalRequired) {
                            throw new Error(
                                `pUSD allowance on your ${sigType === 2 ? 'hosted wallet' : 'wallet'} is below required spend (includes fees). Re-run trading setup (Step 3).`,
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
                                `You don't hold enough ${side} shares in your ${sigType === 2 ? 'hosted wallet' : 'wallet'} to sell this size.`,
                            );
                        }
                        if (!isApproved) {
                            throw new Error(
                                `Outcome-token approval not set on your ${sigType === 2 ? 'hosted wallet' : 'wallet'}. Re-run trading setup (Step 3).`,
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
            // For sigType=3 (deposit wallet): both maker AND signer must be the deposit wallet.
            const orderStruct = {
                salt: generateSalt(),
                maker: funder as Address,
                signer: (sigType === 3 ? funder : address) as Address,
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

            // Sign the order via wagmi
            let signature: `0x${string}`;
            if (sigType === 3) {
                // POLY_1271 (ERC-7739) signing for deposit wallet orders.
                // The outer signing domain is the CTF Exchange V2 domain.
                // The TypedDataSign message embeds the Order + deposit wallet domain fields.
                const exchangeAddress = negRisk ? NEG_RISK_CTF_EXCHANGE : CTF_EXCHANGE;
                const innerSig = await signTypedDataAsync({
                    domain: { ...domain },
                    types: POLY1271_TYPED_DATA_SIGN_TYPES,
                    primaryType: 'TypedDataSign',
                    message: {
                        contents: orderStruct,
                        name: 'DepositWallet',
                        version: '1',
                        chainId: 137n,
                        verifyingContract: funder as Address,
                        salt: BYTES32_ZERO,
                    },
                });
                signature = buildPoly1271Signature(innerSig, exchangeAddress, orderStruct);
            } else {
                // EOA (sigType=0) or Polymarket Safe (sigType=2): standard EIP-712 order signing.
                signature = await signTypedDataAsync({
                    domain: { ...domain },
                    types: ORDER_TYPES,
                    primaryType: 'Order',
                    message: orderStruct,
                });
            }

            // Map order type
            let clobOrderType: string;
            if (orderType === 'Market') {
                clobOrderType = 'FOK'; // Fill-or-kill for market orders
            } else if (expirationSeconds > 0) {
                clobOrderType = 'GTD'; // Good-til-date if has expiration
            } else {
                clobOrderType = 'GTC'; // Good-til-cancelled for limit orders
            }

            const signedOrder: SignedOrder = {
                order: serializeOrderPayload({ ...orderStruct, taker, expiration }),
                signature,
                // Per Polymarket docs: owner MUST be the API key UUID, NOT a wallet address
                // See: https://docs.polymarket.com/trading/deposit-wallets#place-clob-orders
                owner: trading.apiKeys.apiKey,
                orderType: clobOrderType,
            };

            if (typeof window !== 'undefined') {
                console.log('[placeOrder] posting signed order', signedOrder);
            }

            // POST through our server proxy. For hosted-wallets we perform one
            // extra refresh+retry when CLOB briefly reports stale balance.
            let result: any;
            try {
                result = await callTradeApi({
                    action: 'post-order',
                    apiKeys: trading.apiKeys,
                    address,  // L2 POLY_ADDRESS = EOA (owner of API keys)
                    signedOrder,
                });
            } catch (postErr: any) {
                const postMsg = String(postErr?.message || '').toLowerCase();
                const isStaleBalanceLike =
                    postMsg.includes('not_enough_balance') ||
                    postMsg.includes('not enough balance') ||
                    postMsg.includes('insufficient balance') ||
                    postMsg.includes('balance or allowance');

                if ((sigType === 2 || sigType === 3) && isStaleBalanceLike) {
                    const assetType = params.tradeType === 'SELL' ? 'CONDITIONAL' : 'COLLATERAL';
                    const tokenId = params.tradeType === 'SELL' ? params.tokenId : undefined;

                    await callTradeApi({
                        action: 'update-balance-allowance',
                        apiKeys: trading.apiKeys,
                        address,
                        sigType: sigType,
                        assetType,
                        tokenId,
                    }).catch(() => {
                        // Best-effort refresh only.
                    });

                    result = await callTradeApi({
                        action: 'post-order',
                        apiKeys: trading.apiKeys,
                        address,  // L2 POLY_ADDRESS = EOA (owner of API keys)
                        signedOrder,
                    });
                } else {
                    throw postErr;
                }
            }

            const tradeResult: TradeResult = {
                success: result.success !== false,
                orderID: result.orderID,
                status: result.status,
                errorMsg: result.errorMsg,
            };

            if (tradeResult.success) {
                setTradingState('hasCompletedOnboarding', true);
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
            if (isClobBalanceErr && (trading.signatureType === 2 || trading.signatureType === 3)) {
                console.warn(
                    '[placeOrder] CLOB balance/allowance error despite preflight pass — ' +
                    'possible CLOB-side funder mismatch or stale hosted-wallet context. ' +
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
            if (isApprovalErr) {
                setTradingState('isTokensApproved', false);
                setTradingState('isApprovalsReady', false);
                setTradingState('onboardingStatus', 'needs_approvals');
                setTradingState('nextRequiredAction', 'approve_tokens');
            }

            toast({
                title: "Trade Error",
                description: msg,
                variant: "destructive",
            });

            // Mirror the snackbar message in developer logs with raw context
            // to speed up debugging of relayer/CLOB edge cases.
            console.error('[Trade Error]', {
                message: msg,
                rawMessage: rawMsg,
                signatureType: trading.signatureType,
                proxyAddress: trading.proxyAddress,
                nextRequiredAction: trading.nextRequiredAction,
                error,
            });

            throw new Error(msg);
        } finally {
            setIsSubmitting(false);
            setTradingState('onboardingStatus', trading.nextRequiredAction === 'none' ? 'ready' : 'checking');
        }
    }, [address, trading, signTypedDataAsync, getFeeRate, publicClient, setTradingState]);

    // ── Cancel Order ─────────────────────────────────────────────────────

    const cancelOrder = useCallback(async (orderId: string) => {
        if (!address || !trading.apiKeys) return;
        try {
            const result = await callTradeApi({
                action: 'cancel-order',
                apiKeys: trading.apiKeys,
                address,  // L2 POLY_ADDRESS = EOA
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
                address,  // L2 POLY_ADDRESS = EOA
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
                address,  // L2 POLY_ADDRESS = EOA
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
                address,  // L2 POLY_ADDRESS = EOA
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
                    address,  // L2 POLY_ADDRESS = EOA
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
        (trading.signatureType === 2 || trading.signatureType === 3) &&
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
