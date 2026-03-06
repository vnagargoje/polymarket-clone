import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';

export async function loader({ params }: LoaderFunctionArgs) {
    const { id } = params;

    if (!id) {
        return Response.json({ error: "Market ID is required" }, { status: 400 });
    }

    // Live Data Fetch with Slug Support
    try {
        let fetchId = id;

        // 1. Try fetching by ID (Default)
        let response = await fetch(`${GAMMA_API_URL}/${fetchId}`, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });

        // 2. If 404/422/500, try fetching by slug
        if (!response.ok) {
            // console.log(`Fetch by ID failed (${response.status}), trying slug...`);
            response = await fetch(`${GAMMA_API_URL}?slug=${fetchId}`, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
            });
        }

        if (!response.ok) {
            throw new Error(`Gamma API responded with ${response.status}`);
        }

        const data = await response.json();

        // Handle Array (Slug Search) vs Object (ID Fetch)
        const event = Array.isArray(data) ? data[0] : data;

        if (!event) {
            return Response.json({ error: "Market not found" }, { status: 404 });
        }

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
            title: event.title,
            description: event.description || (event.markets?.[0]?.description) || '',
            category: event.tags?.[0]?.label || 'General',
            volume: totalVolume,
            endDate: event.endDate || event.markets?.[0]?.endDate,
            active: event.active,
            image: event.image,
            outcomes: transformedOutcomes,
            clobTokenIds: allClobTokenIds,
            resolutionSource: event.resolutionSource,
            rules: event.rules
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
