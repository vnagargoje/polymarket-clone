import type { LoaderFunctionArgs } from 'react-router';
import { polymarketFetch } from './_shared/polymarket-fetch';

const BRIDGE_HOST = process.env.BRIDGE_API_HOST || 'https://bridge.polymarket.com';

/**
 * Server-side proxy for Polymarket Bridge Supported Assets API.
 * Fetches the list of chains and tokens supported for bridging.
 */
export async function loader({ request }: LoaderFunctionArgs) {
    const upstreamUrl = `${BRIDGE_HOST}/supported-assets`;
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
                'Cache-Control': 'public, max-age=300', // Cache for 5 mins
            },
        });
    } catch (err) {
        console.error('[bridge-assets] upstream fetch failed:', err);
        return Response.json(
            { error: 'Failed to fetch supported assets' },
            { status: 502 }
        );
    }
}
