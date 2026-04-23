import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_MARKETS_URL = 'https://gamma-api.polymarket.com/markets';

function parseStringArray(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((entry) => String(entry)).filter(Boolean);
    if (typeof value === 'string' && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.map((entry) => String(entry)).filter(Boolean) : [];
        } catch {
            return [];
        }
    }
    return [];
}

function collectTags(source: any): string[] {
    const tags = new Set<string>();
    for (const tag of source?.tags || []) {
        const slug = String(tag?.slug || '').trim().toLowerCase();
        if (slug) tags.add(slug);
    }
    for (const event of source?.events || []) {
        for (const tag of event?.tags || []) {
            const slug = String(tag?.slug || '').trim().toLowerCase();
            if (slug) tags.add(slug);
        }
    }
    return [...tags];
}

function getDurationMinutes(source: any) {
    const event = Array.isArray(source?.events) ? source.events[0] : undefined;
    const start = source?.eventStartTime || source?.startDate || event?.startTime || event?.startDate;
    const end = source?.endDate || event?.endDate;
    if (!start || !end) return null;
    const startMs = new Date(start).getTime();
    const endMs = new Date(end).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
    return Math.round((endMs - startMs) / 60000);
}

function isDirectionalRecurringContract(source: any) {
    const outcomes = parseStringArray(source?.outcomes).map((outcome) => outcome.trim().toLowerCase());
    const hasUpDownOutcomes = outcomes.includes('up') && outcomes.includes('down');
    const question = String(source?.question || source?.title || '').toLowerCase();
    return hasUpDownOutcomes || /up\s+or\s+down/.test(question);
}

function isRecurringWindowMarket(source: any) {
    const tags = collectTags(source);
    const isTagged = tags.includes('recurring') || tags.includes('crypto-prices') || tags.includes('up-or-down');
    const isUpDown = isDirectionalRecurringContract(source);
    if (!isUpDown) return false;
    // If tagged as recurring/crypto-prices, it's recurring regardless of duration calc
    if (isTagged) return true;
    // Fallback: check title for time-range pattern like "4:05AM-4:10AM"
    const question = String(source?.question || source?.title || '');
    if (/\d{1,2}:\d{2}(?:AM|PM)-\d{1,2}:\d{2}(?:AM|PM)/i.test(question)) return true;
    const durationMins = getDurationMinutes(source);
    const shortWindow = durationMins !== null && durationMins > 0 && durationMins <= 1440;
    return shortWindow;
}

export async function loader({ params }: LoaderFunctionArgs) {
    const { id } = params;

    if (!id) {
        return Response.json({ error: "Market ID is required" }, { status: 400 });
    }

    // Live Data Fetch with Multi-Endpoint Support
    try {
        let response: Response;
        let isFromEvents = false;
        let prefetchedData: any = null;

        // 1. Try fetching by ID from Events (Standard)
        response = await fetch(`${GAMMA_API_URL}/${id}`, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });

        if (response.ok) {
            isFromEvents = true;
        } else {
            // 2. Try fetching by slug from Events
            const slugResponse = await fetch(`${GAMMA_API_URL}?slug=${id}`, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
            });
            if (slugResponse.ok) {
                const results = await slugResponse.json();
                if (Array.isArray(results) && results.length > 0) {
                    isFromEvents = true;
                    prefetchedData = results;
                } else {
                    // Try Markets endpoint as fallback for short-duration
                    response = await fetch(`${GAMMA_MARKETS_URL}/${id}`, {
                        headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                    });
                    if (!response.ok) {
                        response = await fetch(`${GAMMA_MARKETS_URL}?slug=${id}`, {
                            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                        });
                    }
                }
            }
        }

        if (!prefetchedData && !response.ok) {
            throw new Error(`All Gamma API attempts failed for ${id}`);
        }

        const rawData = prefetchedData || await response.json();
        const eventOrMarket = Array.isArray(rawData) ? rawData[0] : rawData;

        if (!eventOrMarket) {
            return Response.json({ error: "Market not found" }, { status: 404 });
        }

        if (!isFromEvents) {
            // Transform directly from Markets endpoint (Short-duration markets)
            const m = eventOrMarket;
            const outcomes = parseStringArray(m.outcomes);
            const clobTokenIds = parseStringArray(m.clobTokenIds);
            const prices = parseStringArray(m.outcomePrices);
            const tags = collectTags(m);

            const transformedOutcomes = outcomes.map((name: string, i: number) => ({
                id: `${m.id}-${i}`,
                name,
                price: Number(prices[i] || 0),
                volume: 0,
                clobTokenId: clobTokenIds[i] || null,
                conditionId: m.conditionId || null,
                image: m.image || m.twitterCardImage
            }));

            return Response.json({
                id: m.id,
                eventId: m.eventId || m.id,
                title: m.question,
                description: m.description || '',
                category: m.category || 'Crypto',
                volume: Number(m.volume) || Number(m.liquidity) || 0,
                liquidity: Number(m.liquidity) || 0,
                startDate: m.startDate,
                endDate: m.endDate,
                active: m.active,
                closed: m.closed === true,
                image: m.image || m.twitterCardImage,
                outcomes: transformedOutcomes,
                clobTokenIds: clobTokenIds.filter((tid: string) => !!tid),
                conditionId: m.conditionId || null,
                resolutionSource: m.resolutionSource,
                rules: m.rules,
                commentCount: m.commentCount || 0,
                tags,
                isRecurring: isRecurringWindowMarket(m),
                acceptingOrders: m.acceptingOrders !== false,
                seriesSlug: m.seriesTicker || undefined,
                slug: m.slug,
            });
        }

        const event = eventOrMarket;

        const isMultiMarket = event.markets && event.markets.length > 1;

        let transformedOutcomes: any[] = [];
        let allClobTokenIds: string[] = [];
        let totalVolume = Number(event.volume) || 0;

        if (isMultiMarket) {
            // For multi-market events (e.g., "2026 Men's French Open Winner"), 
            // each market in the event represents an outcome (a player).
            // Filter out placeholder outcomes like 'Driver E' or 'Club C' that are inactive or closed
            const validMarkets = event.markets.filter((m: any) => m.active && !m.closed);

            transformedOutcomes = validMarkets.map((market: any, index: number) => {
                const mapOutcomes = market.outcomes ? JSON.parse(market.outcomes) : [];
                const mapPrices = market.outcomePrices ? JSON.parse(market.outcomePrices) : [];
                const mapTokens = market.clobTokenIds ? JSON.parse(market.clobTokenIds) : [];

                // Usually "Yes" is the target for these categorical-like markets
                const yesIndex = mapOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
                const targetIndex = yesIndex >= 0 ? yesIndex : 0;

                const clobTokenId = mapTokens[targetIndex] || mapTokens[0];
                const noIndex = mapOutcomes.findIndex((o: string) => o.toLowerCase() === 'no');
                const clobTokenIdNo = noIndex >= 0 ? mapTokens[noIndex] : (mapTokens.length === 2 ? mapTokens[1 - targetIndex] : null);

                if (clobTokenId) allClobTokenIds.push(clobTokenId);
                if (clobTokenIdNo) allClobTokenIds.push(clobTokenIdNo);

                return {
                    id: market.id || `${event.id}-${index}`,
                    name: market.groupItemTitle || market.title || `Outcome ${index + 1}`,
                    price: Number(mapPrices[targetIndex] || 0),
                    noPrice: noIndex >= 0 ? Number(mapPrices[noIndex] || (1 - Number(mapPrices[targetIndex] || 0))) : (1 - Number(mapPrices[targetIndex] || 0)),
                    volume: Number(market.volume) || 0,
                    clobTokenId: clobTokenId,
                    clobTokenIdNo: clobTokenIdNo,
                    conditionId: market.conditionId,
                    image: market.image || event.image
                };
            });

            const calcVol = validMarkets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
            if (calcVol > totalVolume) totalVolume = calcVol;
        } else {
            // Single-market event (binary or simple multiple choice)
            const mainMarket = event.markets?.[0];
            const outcomes = parseStringArray(mainMarket?.outcomes);
            const outcomePrices = parseStringArray(mainMarket?.outcomePrices);
            const clobTokenIds = parseStringArray(mainMarket?.clobTokenIds);
            allClobTokenIds = clobTokenIds;
            totalVolume = totalVolume || Number(mainMarket?.volume) || 0;

            if (clobTokenIds.length === 2 && outcomes.length === 2) {
                // Simplified direct mapping for binary markets
                // Frontend handles live price correction
                transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                    id: `${mainMarket?.id}-${index}`,
                    name: outcome,
                    price: Number(outcomePrices[index] || 0),
                    volume: 0,
                    clobTokenId: clobTokenIds[index],
                    clobTokenIdNo: clobTokenIds[1 - index],
                    conditionId: mainMarket?.conditionId,
                    image: event.image
                }));
            } else {
                transformedOutcomes = outcomes.map((outcome: string, index: number) => {
                    const yesIndex = outcomes.findIndex((o: string) => o.toLowerCase() === 'yes' || o === 'Yes');
                    const noIndex = outcomes.findIndex((o: string) => o.toLowerCase() === 'no' || o === 'No');

                    // If it's the main Yes outcome, identify its No counterpart
                    const clobTokenId = clobTokenIds[index];
                    let clobTokenIdNo = null;

                    if (clobTokenIds.length === 2) {
                        clobTokenIdNo = clobTokenIds[1 - index];
                    } else if (noIndex >= 0 && clobTokenIds[noIndex]) {
                        clobTokenIdNo = clobTokenIds[noIndex];
                    }

                    return {
                        id: `${mainMarket?.id}-${index}`,
                        name: outcome,
                        price: Number(outcomePrices[index] || 0),
                        noPrice: noIndex >= 0 ? Number(outcomePrices[noIndex] || (1 - Number(outcomePrices[index] || 0))) : (index === yesIndex && clobTokenIds.length === 2 ? Number(outcomePrices[1 - index] || (1 - Number(outcomePrices[index]))) : (1 - Number(outcomePrices[index] || 0))),
                        volume: 0,
                        clobTokenId: clobTokenId,
                        clobTokenIdNo: clobTokenIdNo,
                        conditionId: mainMarket?.conditionId,
                        image: event.image
                    };
                });
            }
        }

        const eventTags = collectTags(event);
        const mainMarketRaw = event.markets?.[0];
        const _isRecurring = isRecurringWindowMarket({
            ...mainMarketRaw,
            events: [event],
            question: mainMarketRaw?.question || event.title,
        });
        // For recurring markets prefer the market question (has time window details)
        const displayTitle = _isRecurring
            ? (mainMarketRaw?.question || event.title)
            : event.title;
        const series = Array.isArray(event.series) ? event.series[0] : undefined;
        const market = {
            id: event.id,
            eventId: event.id,
            title: displayTitle,
            description: event.description || (mainMarketRaw?.description) || '',
            category: event.tags?.[0]?.label || 'General',
            volume: totalVolume,
            liquidity: Number(event.liquidity) || 0,
            startDate: event.startDate || mainMarketRaw?.startDate,
            endDate: event.endDate || mainMarketRaw?.endDate,
            active: event.active,
            closed: event.closed === true || (event.markets || []).every((m: any) => m.closed === true),
            image: event.image,
            outcomes: transformedOutcomes,
            clobTokenIds: allClobTokenIds,
            conditionId: (event.markets || [])
                .map((m: any) => m.conditionId)
                .filter(Boolean)
                .join(',') || null,
            resolutionSource: event.resolutionSource,
            rules: event.rules || mainMarketRaw?.rules,
            commentCount: event.commentCount || 0,
            traderCount: event.traderCount || 0,
            tags: eventTags,
            isRecurring: _isRecurring,
            acceptingOrders: mainMarketRaw?.acceptingOrders !== false,
            seriesSlug: series?.slug || series?.ticker || mainMarketRaw?.seriesTicker,
            slug: event.slug,
        };

        return Response.json(market);

    } catch (error) {
        console.error(`Error fetching market ${id}:`, error);
        return Response.json(
            { error: "Failed to fetch market details" },
            { status: 500 }
        );
    }
}
