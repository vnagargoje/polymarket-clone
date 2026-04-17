import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_MARKETS_URL = 'https://gamma-api.polymarket.com/markets';

export async function loader({ params }: LoaderFunctionArgs) {
    const { id } = params;

    if (!id) {
        return Response.json({ error: "Market ID is required" }, { status: 400 });
    }

    // Live Data Fetch with Multi-Endpoint Support
    try {
        let response: Response | null = null;
        let rawData: any = null;
        let isFromEvents = false;

        // 1. Try fetching by ID from Events (Standard)
        response = await fetch(`${GAMMA_API_URL}/${id}`, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });

        if (response.ok) {
            isFromEvents = true;
            rawData = await response.json();
        } else {
            // 2. Try fetching by slug from Events
            response = await fetch(`${GAMMA_API_URL}/slug/${id}`, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
            });
            if (response.ok) {
                const result = await response.json();
                if (result && result.id) {
                    isFromEvents = true;
                    rawData = result;
                } else {
                    // Try Markets endpoint as fallback for short-duration
                    response = await fetch(`${GAMMA_MARKETS_URL}/${id}`, {
                        headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                    });
                    if (response.ok) {
                        rawData = await response.json();
                    } else {
                        response = await fetch(`${GAMMA_MARKETS_URL}?slug=${id}`, {
                            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                        });
                        if (response.ok) {
                            rawData = await response.json();
                        }
                    }
                }
            }
        }

        if (!rawData || (Array.isArray(rawData) && rawData.length === 0)) {
            return Response.json({ error: "Market not found" }, { status: 404 });
        }

        const eventOrMarket = Array.isArray(rawData) ? rawData[0] : rawData;

        if (!isFromEvents) {
            // Transform directly from Markets endpoint (Short-duration markets)
            const m = eventOrMarket;
            const outcomes = m.outcomes ? (typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : m.outcomes) : [];
            const clobTokenIds = m.clobTokenIds ? (typeof m.clobTokenIds === 'string' ? JSON.parse(m.clobTokenIds) : m.clobTokenIds) : [];
            const prices = m.outcomePrices ? (typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : m.outcomePrices) : [];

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
                slug: m.slug || m.id,
                eventId: m.eventId || m.id,
                title: m.question,
                description: m.description || '',
                category: m.category || 'Crypto',
                volume: Number(m.volume) || Number(m.liquidity) || 0,
                liquidity: Number(m.liquidity) || 0,
                startDate: m.startDate,
                endDate: m.endDate,
                active: m.active,
                image: m.image || m.twitterCardImage,
                outcomes: transformedOutcomes,
                clobTokenIds: clobTokenIds.filter((tid: string) => !!tid),
                conditionId: m.conditionId || null,
                resolutionSource: m.resolutionSource,
                rules: m.rules,
                commentCount: m.commentCount || 0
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
            const outcomes = mainMarket?.outcomes ? JSON.parse(mainMarket.outcomes) : [];
            const outcomePrices = mainMarket?.outcomePrices ? JSON.parse(mainMarket.outcomePrices) : [];
            const clobTokenIds = mainMarket?.clobTokenIds ? JSON.parse(mainMarket.clobTokenIds) : [];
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

        const market = {
            id: event.id,
            slug: event.slug || event.id,
            eventId: event.id,
            title: event.title,
            description: event.description || (event.markets?.[0]?.description) || '',
            category: event.tags?.[0]?.label || 'General',
            volume: totalVolume,
            liquidity: Number(event.liquidity) || 0,
            startDate: event.startDate || event.markets?.[0]?.startDate,
            endDate: event.endDate || event.markets?.[0]?.endDate,
            active: event.active,
            image: event.image,
            outcomes: transformedOutcomes,
            clobTokenIds: allClobTokenIds,
            conditionId: (event.markets || [])
                .map((m: any) => m.conditionId)
                .filter(Boolean)
                .join(',') || null,
            resolutionSource: event.resolutionSource,
            rules: event.rules,
            tags: event.tags,
            commentCount: event.commentCount || 0,
            traderCount: event.traderCount || 0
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
