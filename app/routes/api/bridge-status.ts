import type { LoaderFunctionArgs } from 'react-router';
import { polymarketFetch } from './_shared/polymarket-fetch';

const BRIDGE_HOST = process.env.BRIDGE_API_HOST || 'https://bridge.polymarket.com';

/**
 * Server-side proxy for Polymarket Bridge Status API.
 * Tracks the status of deposits for a given address.
 * Usage: /api/bridge-status?address=0x...
 */
export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const address = url.searchParams.get('address');

    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
        return Response.json({ error: 'Valid Ethereum address required' }, { status: 400 });
    }

    const upstreamUrl = `${BRIDGE_HOST}/status/${address}`;
    try {
        const response = await polymarketFetch(upstreamUrl, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
            },
        });

        const raw = await response.text();

        return new Response(raw, {
            status: response.status,
            headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        console.error('[bridge-status] upstream fetch failed:', err);
        return Response.json(
            { error: 'Failed to fetch bridge status' },
            { status: 502 }
        );
    }
}
