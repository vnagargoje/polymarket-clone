import type { LoaderFunctionArgs } from "react-router";
import { POLYMARKET_ENDPOINTS, isNetworkResolutionError } from '../_shared/polymarket-endpoints';
import { polymarketFetch } from '../_shared/polymarket-fetch';

const GAMMA_EVENTS = `${POLYMARKET_ENDPOINTS.gammaApiBase}/events`;
const DATA_API = POLYMARKET_ENDPOINTS.dataApiBase;
const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };


async function fetchWithTimeout(input: string, init?: RequestInit, timeoutMs = 8000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await polymarketFetch(input, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timeout);
    }
}

export async function loader({ params, request }: LoaderFunctionArgs) {
    const marketId = params.id!;
    const url = new URL(request.url);
    const conditionId = url.searchParams.get('conditionId');
    const activeClobTokenId = url.searchParams.get('activeClobTokenId');
    const activeNoTokenId = url.searchParams.get('activeNoTokenId');

    let targetConditionId = conditionId;

    if (!targetConditionId) {
        const ids = await fetchConditionIds(marketId);
        targetConditionId = ids[0]; // Use the first condition ID as primary
    }

    if (!targetConditionId) {
        return Response.json({ yes: [], no: [] });
    }

    // Handle comma-separated IDs (take the first one)
    const primaryConditionId = targetConditionId.split(',')[0];

    try {
        // Fetch market positions (Top Holders with P&L and Avg Price)
        const fetchUrl = `${DATA_API}/v1/market-positions?market=${primaryConditionId}&limit=100&sortBy=TOTAL_PNL&sortDirection=DESC`;
        const res = await fetchWithTimeout(fetchUrl, { headers: HEADERS }, 8000);

        if (!res.ok) {
            return Response.json({ yes: [], no: [] });
        }

        const data = await res.json();
        
        // Data is usually an array of outcome groups
        // [ { token: "token_id_1", outcome: "Yes", positions: [...] }, ... ]
        
        let yesPositions: any[] = [];
        let noPositions: any[] = [];

        if (Array.isArray(data)) {
            data.forEach((group: any) => {
                const mapped = mapPositions(group.positions || []);
                const outcomeLabel = group.outcome?.toLowerCase();
                const tokenId = group.token;

                if (tokenId === activeClobTokenId || outcomeLabel === 'yes') {
                    yesPositions = mapped;
                } else if (tokenId === activeNoTokenId || outcomeLabel === 'no') {
                    noPositions = mapped;
                } else if (!yesPositions.length) {
                    // Fallback to first group if nothing else matches
                    yesPositions = mapped;
                } else if (!noPositions.length) {
                    noPositions = mapped;
                }
            });
        }

        return Response.json({ yes: yesPositions, no: noPositions });
    } catch (e) {
        // DNS blocks for data-api are common in some regions; keep endpoint resilient.
        if (!isNetworkResolutionError(e)) {
            console.error('[positions] loader error:', e);
        }
        return Response.json({ yes: [], no: [] });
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
            console.error('[positions] fetchConditionIds error:', e);
        }
    }
    return [];
}

function mapPositions(positions: any[]) {
    return positions
        .filter((p: any) => p.avgPrice > 0.0001) // Filter out zero/negligible cost basis (outliers)
        .map((p: any) => {
            const wallet = p.proxyWallet;
            const name = p.name || (wallet ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : 'Anonymous');
            return {
                name,
                initials: getInitials(name),
                avgPrice: p.avgPrice || 0,
                pnl: p.totalPnl || p.cashPnl || 0,
                pnlPercent: p.totalPnlPercent || 0,
                size: p.size || 0,
            };
        });
}

function getInitials(name: string): string {
    if (!name) return '??';
    const parts = name.replace(/[^a-zA-Z0-9\s_]/g, '').split(/[\s_]+/);
    if (parts.length >= 2 && parts[0] && parts[1]) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
}
