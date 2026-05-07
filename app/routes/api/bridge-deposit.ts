import type { ActionFunctionArgs } from 'react-router';
import { polymarketFetch } from './_shared/polymarket-fetch';

const BRIDGE_HOST = process.env.BRIDGE_API_HOST || 'https://bridge.polymarket.com';

/**
 * Server-side proxy for Polymarket Bridge Deposit API.
 * Handles POST /deposit to register a wallet and get deposit addresses.
 * Must be server-side because CORS is enforced by bridge.polymarket.com.
 */
export async function action({ request }: ActionFunctionArgs) {
    if (request.method !== 'POST') {
        return Response.json({ error: 'POST required' }, { status: 405 });
    }

    let body: any = null;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { address } = body;
    if (!address || typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
        return Response.json({ error: 'Valid Ethereum address required' }, { status: 400 });
    }

    const upstreamUrl = `${BRIDGE_HOST}/deposit`;
    try {
        const response = await polymarketFetch(upstreamUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({ address }),
        });

        const raw = await response.text();

        // Pass through the status and content-type from bridge
        return new Response(raw, {
            status: response.status,
            headers: {
                'Content-Type': response.headers.get('Content-Type') || 'application/json',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        const msg = err && typeof err === 'object' && 'message' in err
            ? (err as any).message
            : String(err);

        console.error('[bridge-deposit] upstream fetch failed:', msg);

        return Response.json(
            {
                error: 'Bridge service unreachable. Check your internet connection or try again in a moment. (If you are in India, configure /etc/hosts with bridge.polymarket.com IP)',
                name: 'BRIDGE_CONNECT_ERROR',
            },
            { status: 502 },
        );
    }
}
