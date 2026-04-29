/**
 * Server-side proxy for Polymarket CLOB trading endpoints.
 * Accepts signed orders + L2 credentials from the client and forwards to CLOB API.
 */

import type { ActionFunctionArgs } from "react-router";

const CLOB_API_URL = 'https://clob.polymarket.com';

async function buildL2Headers(
    apiKey: string,
    secret: string,
    passphrase: string,
    timestamp: string,
    method: string,
    path: string,
    body: string = '',
): Promise<Record<string, string>> {
    const message = timestamp + method.toUpperCase() + path + body;

    const encoder = new TextEncoder();
    // Polymarket's L2 secret is URL-safe base64 (chars '-' and '_'); convert to
    // standard base64 + pad before atob, which only accepts the standard alphabet.
    const standardSecret = secret
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    const padded = standardSecret + '='.repeat((4 - (standardSecret.length % 4)) % 4);
    const keyData = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
    // Polymarket requires URL-safe base64 (per @polymarket/clob-client hmac.ts):
    // '+' → '-', '/' → '_', but keep the '=' padding.
    const signature = btoa(String.fromCharCode(...new Uint8Array(sig)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    return {
        'POLY_SIGNATURE': signature,
        'POLY_TIMESTAMP': timestamp,
        'POLY_API_KEY': apiKey,
        'POLY_PASSPHRASE': passphrase,
    };
}

export async function action({ request }: ActionFunctionArgs) {
    if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    try {
        const body = await request.json();
        const { action: tradeAction, apiKeys, address, ...payload } = body;

        if (!apiKeys?.apiKey || !apiKeys?.secret || !apiKeys?.passphrase || !address) {
            return Response.json({ error: 'Missing API credentials or address' }, { status: 400 });
        }

        const timestamp = Math.floor(Date.now() / 1000).toString();

        switch (tradeAction) {
            case 'post-order': {
                const { signedOrder } = payload;
                if (!signedOrder) {
                    return Response.json({ error: 'Missing signed order' }, { status: 400 });
                }

                const sigType = signedOrder?.order?.signatureType;

                // For sigType=2 (Safe funder), force CLOB to refresh its
                // internal balance cache right before posting the order.
                if (sigType === 2) {
                    const refreshPath = '/balance-allowance/update?signature_type=2&asset_type=COLLATERAL';
                    const refreshHeaders = await buildL2Headers(
                        apiKeys.apiKey,
                        apiKeys.secret,
                        apiKeys.passphrase,
                        timestamp,
                        'GET',
                        '/balance-allowance/update',
                        '',
                    );

                    const refreshResp = await fetch(`${CLOB_API_URL}${refreshPath}`, {
                        method: 'GET',
                        headers: {
                            'Content-Type': 'application/json',
                            'POLY_ADDRESS': address,
                            ...refreshHeaders,
                        },
                    });

                    const refreshRaw = await refreshResp.text();

                    const checkPath = '/balance-allowance?signature_type=2&asset_type=COLLATERAL';
                    const checkHeaders = await buildL2Headers(
                        apiKeys.apiKey,
                        apiKeys.secret,
                        apiKeys.passphrase,
                        timestamp,
                        'GET',
                        '/balance-allowance',
                        '',
                    );

                    const checkResp = await fetch(`${CLOB_API_URL}${checkPath}`, {
                        method: 'GET',
                        headers: {
                            'Content-Type': 'application/json',
                            'POLY_ADDRESS': address,
                            ...checkHeaders,
                        },
                    });

                    const checkRaw = await checkResp.text();

                    console.info('[trade/post-order] sigType=2 preflight refresh/check', {
                        refreshStatus: refreshResp.status,
                        refreshBody: refreshRaw,
                        balanceAllowanceStatus: checkResp.status,
                        balanceAllowanceBody: checkRaw,
                        maker: signedOrder?.order?.maker,
                        signer: signedOrder?.order?.signer,
                    });
                }

                // Build the exact payload shape Polymarket CLOB expects.
                // Ref: @polymarket/clob-client `orderToJson` + `NewOrder<T>`.
                // Notes:
                //   - order.salt must be a JSON number (not string)
                //   - top-level must include deferExec, postOnly, owner (apiKey), orderType
                const { order, signature, owner, orderType } = signedOrder;
                const orderPayload = {
                    order: {
                        ...order,
                        salt: Number.parseInt(String(order.salt), 10),
                        signature,
                    },
                    owner,
                    orderType,
                    deferExec: false,
                    postOnly: false,
                };
                const orderBody = JSON.stringify(orderPayload);
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'POST', '/order', orderBody,
                );

                const response = await fetch(`${CLOB_API_URL}/order`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                    body: orderBody,
                });

                const raw = await response.text();
                let data: any;
                try {
                    data = JSON.parse(raw);
                } catch {
                    data = { error: raw };
                }

                if (!response.ok) {
                    // Surface full upstream detail so the client can show it.
                    console.error('[trade/post-order] CLOB rejected order', {
                        status: response.status,
                        upstreamBody: raw,
                        sentPayload: orderPayload,
                        ...(sigType === 2 && {
                            sigType2Diagnostics: {
                                maker: signedOrder?.order?.maker,
                                signer: signedOrder?.order?.signer,
                                funderMatchesMaker: signedOrder?.order?.maker !== signedOrder?.order?.signer,
                                note: 'For sigType 2: maker=Safe proxy, signer=EOA — check funder registration and USDC allowance on the Safe',
                            },
                        }),
                    });
                }
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'cancel-order': {
                const { orderId } = payload;
                if (!orderId) {
                    return Response.json({ error: 'Missing order ID' }, { status: 400 });
                }

                const cancelBody = JSON.stringify({ orderID: orderId });
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'DELETE', '/order', cancelBody,
                );

                const response = await fetch(`${CLOB_API_URL}/order`, {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                    body: cancelBody,
                });

                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'cancel-all': {
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'DELETE', '/cancel-all', '',
                );

                const response = await fetch(`${CLOB_API_URL}/cancel-all`, {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                });

                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'get-open-orders': {
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'GET', '/data/orders', '',
                );

                const response = await fetch(`${CLOB_API_URL}/data/orders`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                });

                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'get-trades': {
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'GET', '/data/trades', '',
                );

                const response = await fetch(`${CLOB_API_URL}/data/trades`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                });

                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'heartbeat': {
                const { heartbeatId } = payload;
                const hbBody = JSON.stringify({ heartbeat_id: heartbeatId || '' });
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'POST', '/heartbeat', hbBody,
                );

                const response = await fetch(`${CLOB_API_URL}/heartbeat`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                    body: hbBody,
                });

                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            // Instructs the CLOB to re-read the Safe's on-chain USDC.e balance
            // and allowances and update its internal cache. Must be called:
            //   • after the trading setup (step 3 approvals) completes, and
            //   • before each order attempt so the CLOB sees fresh funds.
            // Without this, the CLOB cache stays at 0 even when the Safe is funded.
            case 'update-balance-allowance': {
                const { sigType = 2, assetType = 'COLLATERAL', tokenId } = payload;
                const qp = new URLSearchParams({
                    signature_type: String(sigType),
                    asset_type: assetType,
                });
                if (tokenId) qp.set('token_id', tokenId);
                const baEndpoint = '/balance-allowance/update';
                const l2Headers = await buildL2Headers(
                    apiKeys.apiKey, apiKeys.secret, apiKeys.passphrase,
                    timestamp, 'GET', baEndpoint, '',
                );
                const response = await fetch(`${CLOB_API_URL}${baEndpoint}?${qp.toString()}`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        'POLY_ADDRESS': address,
                        ...l2Headers,
                    },
                });
                const data = await response.json().catch(() => ({}));
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'get-fee-rate': {
                const { tokenId } = payload;
                const response = await fetch(`${CLOB_API_URL}/fee-rate?token_id=${tokenId}`, {
                    headers: { 'Accept': 'application/json' },
                });
                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            case 'get-market-info': {
                const { conditionId } = payload;
                const response = await fetch(`${CLOB_API_URL}/markets/${conditionId}`, {
                    headers: { 'Accept': 'application/json' },
                });
                const data = await response.json();
                return Response.json(data, { status: response.ok ? 200 : response.status });
            }

            default:
                return Response.json({ error: `Unknown action: ${tradeAction}` }, { status: 400 });
        }
    } catch (error) {
        console.error('Trade API error:', error);
        return Response.json(
            { error: 'Trade request failed', details: error instanceof Error ? error.message : 'Unknown error' },
            { status: 500 },
        );
    }
}
