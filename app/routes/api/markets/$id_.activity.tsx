import type { LoaderFunctionArgs } from "react-router";
import { POLYMARKET_ENDPOINTS, isNetworkResolutionError } from '../_shared/polymarket-endpoints';
import { polymarketFetch } from '../_shared/polymarket-fetch';

const GAMMA_EVENTS = `${POLYMARKET_ENDPOINTS.gammaApiBase}/events`;
const DATA_API = `${POLYMARKET_ENDPOINTS.dataApiBase}/trades`;
const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };

export async function loader({ params, request }: LoaderFunctionArgs) {
    const marketId = params.id!;
    const url = new URL(request.url);
    const conditionId = url.searchParams.get('conditionId');
    const eventId = url.searchParams.get('eventId');
    const side = url.searchParams.get('side'); // BUY or SELL
    const limit = url.searchParams.get('limit') || '50';
    const offset = url.searchParams.get('offset');
    const end = url.searchParams.get('end');

    const fetchUrl = new URL(DATA_API);
    fetchUrl.searchParams.append('limit', limit);
    if (offset) fetchUrl.searchParams.append('offset', offset);
    if (end) fetchUrl.searchParams.append('end', end);
    fetchUrl.searchParams.append('sortBy', 'TIMESTAMP');
    fetchUrl.searchParams.append('sortDirection', 'DESC');
    if (side) fetchUrl.searchParams.append('side', side);

    if (eventId && !isNaN(Number(eventId))) {
        fetchUrl.searchParams.append('eventId', eventId);
    } else {
        let targetConditionId = conditionId;
        if (!targetConditionId) {
            const ids = await fetchConditionIds(marketId);
            targetConditionId = ids.join(',');
        }
        if (targetConditionId) {
            fetchUrl.searchParams.append('market', targetConditionId);
        } else if (!isNaN(Number(marketId))) {
            // Fallback: if marketId itself is the numeric eventId
            fetchUrl.searchParams.append('eventId', marketId);
        } else {
            return Response.json([]);
        }
    }

    try {
        const res = await polymarketFetch(fetchUrl.toString(), { headers: HEADERS });

        if (!res.ok) {
            return Response.json([]);
        }

        const data = await res.json();

        // Map to internal Activity type
        return Response.json(mapActivity(data));
    } catch (e) {
        if (!isNetworkResolutionError(e)) {
            console.error('[activity] loader error:', e);
        }
        return Response.json([]);
    }
}

async function fetchConditionIds(marketId: string): Promise<string[]> {
    try {
        const res = await fetch(`${GAMMA_EVENTS}/${marketId}`, { headers: HEADERS });
        if (res.ok) {
            const event = await res.json();
            const ids = (event.markets ?? []).map((m: any) => m.conditionId).filter(Boolean);
            if (ids.length > 0) return ids;
        }
        const res2 = await fetch(`${GAMMA_EVENTS}?slug=${marketId}&limit=1`, { headers: HEADERS });
        if (res2.ok) {
            const arr = await res2.json();
            const event = Array.isArray(arr) ? arr[0] : arr;
            return (event?.markets ?? []).map((m: any) => m.conditionId).filter(Boolean);
        }
    } catch (e) {
        if (!isNetworkResolutionError(e)) {
            console.error('[activity] fetchConditionIds error:', e);
        }
    }
    return [];
}

function mapActivity(data: any[]) {
    if (!Array.isArray(data)) return [];

    return data.map((item: any) => {
        // Calculate USDC size if missing
        const usdcSize = item.usdcSize || (item.size * item.price);

        // Extract candidate name from title if it's a "Will X win..." format
        let candidate = '';
        if (item.title && item.title.includes('Will ')) {
            candidate = item.title
                .replace(/^Will /, '')
                .replace(/ win the (.*)\?$/, '')
                .trim();
        }

        return {
            id: item.transactionHash || Math.random().toString(36).substr(2, 9),
            timestamp: item.timestamp * 1000, // convert seconds to ms
            userAddress: item.proxyWallet,
            userName: item.pseudonym || item.name,
            // userName: item.name || item.pseudonym || (item.proxyWallet ? `${item.proxyWallet.slice(0, 6)}...${item.proxyWallet.slice(-4)}` : 'Anonymous'),
            profileImage: item.profileImageOptimized || item.profileImage,
            type: item.type,
            side: item.side,
            size: item.size,
            price: item.price,
            usdcSize: usdcSize,
            outcome: item.outcome,
            candidate: candidate, // New field for UI
            title: item.title,
        };
    });
}
