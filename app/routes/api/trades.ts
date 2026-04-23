import type { LoaderFunctionArgs } from "react-router";
import { POLYMARKET_ENDPOINTS, isNetworkResolutionError } from './_shared/polymarket-endpoints';
import { polymarketFetch } from './_shared/polymarket-fetch';

/**
 * Server-side proxy for a user's trade history.
 *
 * Browser: GET /api/trades?user=0x...&limit=50&offset=0&market=<conditionId>
 * Server:  GET https://data-api.polymarket.com/trades?user=0x...
 *
 * Polymarket's `data-api` does not emit permissive CORS headers for browser
 * origins, so we proxy the call here. The upstream returns the most recent
 * trades for the given user (optionally constrained to a single market).
 */
const DATA_API_TRADES = `${POLYMARKET_ENDPOINTS.dataApiBase}/trades`;
const HEADERS = { Accept: 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const user = url.searchParams.get('user');
    if (!user) {
        return Response.json({ error: "'user' query param is required" }, { status: 400 });
    }

    const limit = url.searchParams.get('limit') || '100';
    const offset = url.searchParams.get('offset');
    const market = url.searchParams.get('market');     // conditionId filter
    const side = url.searchParams.get('side');         // BUY | SELL
    const takerOnly = url.searchParams.get('takerOnly'); // true → only taker trades

    const upstream = new URL(DATA_API_TRADES);
    upstream.searchParams.append('user', user.toLowerCase());
    upstream.searchParams.append('limit', limit);
    if (offset) upstream.searchParams.append('offset', offset);
    if (market) upstream.searchParams.append('market', market);
    if (side) upstream.searchParams.append('side', side);
    if (takerOnly) upstream.searchParams.append('takerOnly', takerOnly);
    upstream.searchParams.append('sortBy', 'TIMESTAMP');
    upstream.searchParams.append('sortDirection', 'DESC');

    try {
        const res = await polymarketFetch(upstream.toString(), { headers: HEADERS });
        if (!res.ok) {
            console.warn('[api/trades] upstream non-ok', res.status, upstream.toString());
            return Response.json([], {
                headers: { 'Cache-Control': 'no-store' },
                status: 200,
            });
        }
        const data = await res.json();
        const arr = Array.isArray(data) ? data : [];
        if (process.env.NODE_ENV !== 'production') {
            console.log(`[api/trades] ${arr.length} trades for ${user} (${upstream.toString()})`);
        }
        return Response.json(arr, {
            headers: { 'Cache-Control': 'private, max-age=5' },
        });
    } catch (err) {
        if (!isNetworkResolutionError(err)) {
            console.error('[api/trades] loader error:', err);
        }
        return Response.json([], { status: 200 });
    }
}
