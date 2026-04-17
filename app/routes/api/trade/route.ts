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
    const keyData = Uint8Array.from(atob(secret), c => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
    const signature = btoa(String.fromCharCode(...new Uint8Array(sig)));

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

                const orderBody = JSON.stringify(signedOrder);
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

                const data = await response.json();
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
