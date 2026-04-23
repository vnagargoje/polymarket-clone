import type { LoaderFunctionArgs } from "react-router";
import { POLYMARKET_ENDPOINTS, isNetworkResolutionError } from '../_shared/polymarket-endpoints';
import { polymarketFetch } from '../_shared/polymarket-fetch';

const GAMMA_EVENTS = `${POLYMARKET_ENDPOINTS.gammaApiBase}/events`;
const DATA_API = POLYMARKET_ENDPOINTS.dataApiBase;
const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };
const BATCH_SIZE = 5; // max conditionIds per request to avoid URL limit

export async function loader({ params, request }: LoaderFunctionArgs) {
    const marketId = params.id!;
    const url = new URL(request.url);
    let conditionIds: string[] = url.searchParams.get('conditionId')?.split(',').filter(Boolean) ?? [];

    if (conditionIds.length === 0) {
        conditionIds = await fetchConditionIds(marketId);
    }


    if (conditionIds.length === 0) {
        return Response.json({ yes: [], no: [] });
    }

    // Batch into groups of BATCH_SIZE to avoid URL length limits
    const batches: string[][] = [];
    for (let i = 0; i < conditionIds.length; i += BATCH_SIZE) {
        batches.push(conditionIds.slice(i, i + BATCH_SIZE));
    }

    const allGroups: Array<{ token: string; holders: any[] }> = [];

    await Promise.all(batches.map(async (batch) => {
        const PAGE = 20;
        const PAGES_NEEDED = 5; // 5 × 20 = 100 holders max, all fetched in parallel
        const offsets = Array.from({ length: PAGES_NEEDED }, (_, i) => i * PAGE);

        const pages = await Promise.all(offsets.map(async (offset) => {
            try {
                const res = await polymarketFetch(
                    `${DATA_API}/holders?market=${batch.join(',')}&limit=${PAGE}&offset=${offset}&minBalance=1`,
                    { headers: HEADERS }
                );
                if (!res.ok) return [];
                return (await res.json()) as Array<{ token: string; holders: any[] }>;
            } catch { return []; }
        }));

        const tokenMap = new Map<string, any[]>();
        for (const groups of pages) {
            for (const g of groups) {
                if (!tokenMap.has(g.token)) tokenMap.set(g.token, []);
                tokenMap.get(g.token)!.push(...(g.holders ?? []));
            }
        }
        for (const [token, holders] of tokenMap) {
            allGroups.push({ token, holders });
        }
    }));


    const activeClobTokenId = url.searchParams.get('activeClobTokenId');
    const activeNoTokenId   = url.searchParams.get('activeNoTokenId');

    let yes: any[] = [];
    let no: any[] = [];

    if (activeClobTokenId) {
        // YES holders = group for the YES token of the selected outcome
        const yesGroup = allGroups.find(g => g.token === activeClobTokenId);
        yes = mapHolders(yesGroup?.holders ?? []);

        // NO holders = group for the NO token of the selected outcome
        const noGroup = activeNoTokenId
            ? allGroups.find(g => g.token === activeNoTokenId)
            : allGroups.find(g => g.token !== activeClobTokenId); // fallback: first other token
        no = mapHolders(noGroup?.holders ?? []);
    } else if (conditionIds.length === 1) {
        yes = mapHolders(allGroups[0]?.holders ?? []);
        no  = mapHolders(allGroups[1]?.holders ?? []);
    } else {
        // Multi-market: aggregate by outcomeIndex across all candidate markets
        const yesAll: any[] = [];
        const noAll: any[] = [];
        for (const group of allGroups) {
            for (const h of (group.holders ?? [])) {
                if (h.outcomeIndex === 0) yesAll.push(h);
                else noAll.push(h);
            }
        }
        yes = mapHolders(yesAll);
        no  = mapHolders(noAll);
    }

    return Response.json({ yes, no });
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
            console.error('[holders] fetchConditionIds error:', e);
        }
    }
    return [];
}

function mapHolders(holders: any[]) {
    const map = new Map<string, { name: string; initials: string; amount: number }>();
    for (const h of holders) {
        const wallet = h.proxyWallet;
        if (!wallet) continue;
        if (!h.displayUsernamePublic) continue; // hide market makers / bots like main Polymarket
        const name = h.pseudonym || h.name || `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
        const existing = map.get(wallet);
        if (existing) existing.amount += h.amount ?? 0;
        else map.set(wallet, { name, initials: getInitials(name), amount: h.amount ?? 0 });
    }
    return [...map.values()]
        .filter(h => h.amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 100)
        .map((h, i) => ({ rank: i + 1, name: h.name, initials: h.initials, shares: Math.round(h.amount) }));
}

function getInitials(name: string): string {
    if (!name) return '??';
    const parts = name.replace(/[^a-zA-Z0-9\s_]/g, '').split(/[\s_]+/);
    if (parts.length >= 2 && parts[0] && parts[1]) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
}
