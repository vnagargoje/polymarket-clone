import type { ActionFunctionArgs } from "react-router";

// Server-side RPC proxy — avoids CORS issues with upstream providers.
// Maps chainId → ordered list of RPC URLs. First successful response wins.
// Ankr's public endpoints now require an API key, so we use other public RPCs
// and fail over on HTTP errors or JSON-RPC error responses.
const RPC_URLS: Record<number, string[]> = {
    137: [
        process.env.POLYGON_RPC_URL,
        'https://polygon-bor-rpc.publicnode.com',
        'https://polygon.drpc.org',
        'https://polygon-rpc.com',
        'https://polygon.llamarpc.com',
    ].filter(Boolean) as string[],
    1: [
        process.env.ETHEREUM_RPC_URL,
        'https://ethereum-rpc.publicnode.com',
        'https://eth.llamarpc.com',
        'https://eth.drpc.org',
    ].filter(Boolean) as string[],
    8453: [
        process.env.BASE_RPC_URL,
        'https://mainnet.base.org',
        'https://base-rpc.publicnode.com',
        'https://base.llamarpc.com',
    ].filter(Boolean) as string[],
    42161: [
        process.env.ARBITRUM_RPC_URL,
        'https://arbitrum-one-rpc.publicnode.com',
        'https://arbitrum.llamarpc.com',
        'https://arbitrum.drpc.org',
    ].filter(Boolean) as string[],
};

const DEFAULT_CHAIN_ID = 137;

/**
 * Returns true ONLY for transport/provider-internal errors that should trigger
 * failover to the next upstream RPC. Contract-level errors (reverts, gas
 * estimation failures, nonce issues, etc.) are legitimate responses that the
 * client (wagmi/viem) needs to receive verbatim — failing over on them would
 * (a) hide the real revert reason from the user and (b) eventually surface as
 * a confusing HTTP 502 once every upstream is exhausted.
 *
 * Failover codes (provider-internal):
 *   -32603 generic internal error
 *   -32005 rate limit / request limit exceeded
 *   -32002 resource unavailable (some providers use this for "node syncing")
 *   -32099 reserved provider-internal
 *
 * Pass-through codes (real RPC responses the client must see):
 *   3       contract revert (with `data` field carrying the revert payload)
 *   -32000  generic execution error (revert / out of gas / nonce too low)
 *   -32601  method not supported (provider quirk; client handles)
 *   -32602  invalid params
 *   -32700/-32600 JSON / request errors — also client's problem
 */
function shouldFailOver(data: unknown): boolean {
    if (!data || typeof data !== 'object') return true;
    if (Array.isArray(data)) {
        return data.some((item) => shouldFailOver(item));
    }
    const obj = data as Record<string, unknown>;
    if ('error' in obj && obj.error) {
        const err = obj.error as { code?: number };
        const FAILOVER_CODES = new Set<number>([-32603, -32005, -32002, -32099]);
        return typeof err.code === 'number' && FAILOVER_CODES.has(err.code);
    }
    return false;
}

export async function action({ request }: ActionFunctionArgs) {
    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
            },
        });
    }

    if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return new Response('Invalid JSON', { status: 400 });
    }

    const url = new URL(request.url);
    const chainId = parseInt(url.searchParams.get('chainId') ?? String(DEFAULT_CHAIN_ID), 10);
    const urls = RPC_URLS[chainId] ?? RPC_URLS[DEFAULT_CHAIN_ID];

    const payload = JSON.stringify(body);
    let lastError: unknown = null;

    for (const rpcUrl of urls) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);

            const upstream = await fetch(rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload,
                signal: controller.signal,
            });
            clearTimeout(timer);

            if (!upstream.ok) {
                lastError = `HTTP ${upstream.status} from ${rpcUrl}`;
                continue;
            }

            const data = await upstream.json();

            if (shouldFailOver(data)) {
                lastError = data;
                continue;
            }

            return new Response(JSON.stringify(data), {
                status: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*',
                },
            });
        } catch (err) {
            lastError = err;
            continue;
        }
    }

    const errBody = typeof lastError === 'object' && lastError !== null
        ? lastError
        : { error: { code: -32603, message: `RPC proxy: all upstreams failed (${String(lastError)})` } };

    return new Response(JSON.stringify(errBody), {
        status: 502,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
    });
}
