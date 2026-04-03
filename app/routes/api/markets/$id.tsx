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
        let response: Response;
        let isFromEvents = false;

        // 1. Try fetching by ID from Events (Standard)
        response = await fetch(`${GAMMA_API_URL}/${id}`, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });

        if (response.ok) {
            isFromEvents = true;
        } else {
            // 2. Try fetching by slug from Events
            response = await fetch(`${GAMMA_API_URL}?slug=${id}`, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
            });
            if (response.ok) {
                const results = await response.json();
                if (Array.isArray(results) && results.length > 0) {
                    isFromEvents = true;
                    // We'll pass the first item later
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

        if (!response.ok) {
            throw new Error(`All Gamma API attempts failed for ${id}`);
        }

        const rawData = await response.json();
        const eventOrMarket = Array.isArray(rawData) ? rawData[0] : rawData;

        if (!eventOrMarket) {
            return Response.json({ error: "Market not found" }, { status: 404 });
        }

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
                image: m.image || m.twitterCardImage,
                outcomes: transformedOutcomes,
                clobTokenIds: clobTokenIds.filter((tid: string) => !!tid),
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
                if (clobTokenId) {
                    allClobTokenIds.push(clobTokenId);
                }

                return {
                    id: market.id || `${event.id}-${index}`,
                    name: market.groupItemTitle || market.title || `Outcome ${index + 1}`,
                    price: Number(mapPrices[targetIndex] || 0),
                    volume: Number(market.volume) || 0,
                    clobTokenId: clobTokenId,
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
                // For binary markets, match by price proximity
                try {
                    // Fetch live prices for both tokens using midpoint
                    const [price0Response, price1Response] = await Promise.all([
                        fetch(`https://clob.polymarket.com/midpoint?token_id=${clobTokenIds[0]}`, {
                            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                        }),
                        fetch(`https://clob.polymarket.com/midpoint?token_id=${clobTokenIds[1]}`, {
                            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                        })
                    ]);

                    const livePrice0 = price0Response.ok ? Number((await price0Response.json()).mid) : null;
                    const livePrice1 = price1Response.ok ? Number((await price1Response.json()).mid) : null;

                    // Match outcomes to tokens by price proximity
                    const outcome0Price = Number(outcomePrices[0]);
                    const outcome1Price = Number(outcomePrices[1]);

                    const match0to0 = livePrice0 ? Math.abs(outcome0Price - livePrice0) : Infinity;
                    const match0to1 = livePrice1 ? Math.abs(outcome0Price - livePrice1) : Infinity;
                    const match1to0 = livePrice0 ? Math.abs(outcome1Price - livePrice0) : Infinity;
                    const match1to1 = livePrice1 ? Math.abs(outcome1Price - livePrice1) : Infinity;

                    const directMatch = match0to0 + match1to1;
                    const swappedMatch = match0to1 + match1to0;
                    const shouldSwap = swappedMatch < directMatch;

                    transformedOutcomes = outcomes.map((outcome: string, index: number) => {
                        const tokenIndex = shouldSwap ? (1 - index) : index;
                        return {
                            id: `${mainMarket?.id}-${index}`,
                            name: outcome,
                            price: Number(outcomePrices[index] || 0),
                            volume: 0,
                            clobTokenId: clobTokenIds[tokenIndex],
                            image: event.image
                        };
                    });
                } catch (error) {
                    console.error('Error in smart matching:', error);
                    // Fallback to simple index mapping
                    transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                        id: `${mainMarket?.id}-${index}`,
                        name: outcome,
                        price: Number(outcomePrices[index] || 0),
                        volume: 0,
                        clobTokenId: clobTokenIds[index],
                        image: event.image
                    }));
                }
            } else {
                // For non-binary markets, use simple index mapping
                transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                    id: `${mainMarket?.id}-${index}`,
                    name: outcome,
                    price: Number(outcomePrices[index] || 0),
                    volume: 0,
                    clobTokenId: clobTokenIds[index],
                    image: event.image
                }));
            }
        }

        const market = {
            id: event.id,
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
            resolutionSource: event.resolutionSource,
            rules: event.rules,
            commentCount: event.commentCount || 0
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
