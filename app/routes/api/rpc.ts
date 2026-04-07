import type { ActionFunctionArgs } from "react-router";

// Server-side RPC proxy — avoids CORS issues with upstream providers
// Maps chainId → RPC URL (all calls go through this server, never the browser)
const RPC_URLS: Record<number, string> = {
    137: 'https://rpc.ankr.com/polygon',       // Polygon mainnet
    1: 'https://rpc.ankr.com/eth',           // Ethereum mainnet
    8453: 'https://mainnet.base.org',          // Base
    42161: 'https://rpc.ankr.com/arbitrum',    // Arbitrum
};

const DEFAULT_RPC = 'https://rpc.ankr.com/polygon';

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

    // Support chainId as a query param: /api/rpc?chainId=137
    const url = new URL(request.url);
    const chainId = parseInt(url.searchParams.get('chainId') ?? '137', 10);
    const rpcUrl = RPC_URLS[chainId] ?? DEFAULT_RPC;

    try {
        const upstream = await fetch(rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        const data = await upstream.json();

        return new Response(JSON.stringify(data), {
            status: upstream.status,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
            },
        });
    } catch (err) {
        return new Response(JSON.stringify({ error: 'RPC proxy error' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
        });
    }
}
