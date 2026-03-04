import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';

export async function loader({ params }: LoaderFunctionArgs) {
    const { id } = params;

    if (!id) {
        return Response.json({ error: "Market ID is required" }, { status: 400 });
    }

    // HANDLE MOCK DATA
    if (id.startsWith('mock-') || id === '32228') {
        // Hero Market: Balance of Power (Matches User Screenshot)
        // if (id === '32228') {
        //     return Response.json({
        //         id: '32228',
        //         title: "Balance of Power: 2026 Midterms",
        //         description: "This market will resolve according to the result of the 2026 United States midterm elections. It references the makeup of the US Senate and House of Representatives.",
        //         category: "Politics",
        //         volume: 2368309 + Math.floor(Math.random() * 10000), // Dynamic Volume
        //         endDate: "2026-11-03T00:00:00Z",
        //         active: true,
        //         image: "https://polymarket-upload.s3.us-east-2.amazonaws.com/balance-of-power-2026.png",
        //         outcomes: [
        //             { id: "32228-0", name: "R Senate, D House", price: 0.46 + (Math.random() * 0.04 - 0.02), volume: 559016 + Math.floor(Math.random() * 500) },
        //             { id: "32228-1", name: "Democrats Sweep", price: 0.38 + (Math.random() * 0.04 - 0.02), volume: 560400 + Math.floor(Math.random() * 500) },
        //             { id: "32228-2", name: "Republicans Sweep", price: 0.14 + (Math.random() * 0.02 - 0.01), volume: 525390 + Math.floor(Math.random() * 500) },
        //             { id: "32228-3", name: "D Senate, R House", price: 0.015 + (Math.random() * 0.01 - 0.005), volume: 377280 + Math.floor(Math.random() * 500) }
        //         ],
        //         clobTokenIds: ["32228-0", "32228-1", "32228-2", "32228-3"]
        //     });
        // }

        // Hero Market: Tariff Revenue (Matches User's Second Screenshot)
        // if (id === '32229') {
        //     return Response.json({
        //         id: '32229',
        //         title: "How much revenue will the U.S. raise from tariffs in 2025?",
        //         description: "This market will resolve according to the official U.S. Treasury receipts for customs duties/tariffs for the 2025 calendar year.",
        //         category: "Finance",
        //         volume: 7355634 + Math.floor(Math.random() * 50000), // Dynamic Volume
        //         endDate: "2026-02-28T00:00:00Z",
        //         active: true,
        //         image: "https://placehold.co/400x400/16a34a/FFFFFF/png?text=$", // Dollar sign icon
        //         outcomes: [
        //             { id: "32229-0", name: "<$100b", price: 0.89 + (Math.random() * 0.02 - 0.01), volume: 1493861 + Math.floor(Math.random() * 1000) },
        //             { id: "32229-1", name: "$100–200b", price: 0.02 + (Math.random() * 0.01 - 0.005), volume: 1323697 + Math.floor(Math.random() * 1000) },
        //             { id: "32229-2", name: "$200–500b", price: 0.09 + (Math.random() * 0.02 - 0.01), volume: 770160 + Math.floor(Math.random() * 1000) }
        //         ],
        //         clobTokenIds: ["32229-0", "32229-1", "32229-2"]
        //     });
        // }

        // Hero Market: Rojas guilty (ID 21206) - Matches screenshot Price 12.7 & Vol ~44k
        // if (id === '21206') {
        //     return Response.json({
        //         id: '21206',
        //         title: "Rojas guilty in Texas illegal abortion case?",
        //         description: "This market will resolve to 'Yes' if Rojas is found guilty in the Texas illegal abortion case by the date specified.",
        //         category: "Politics",
        //         volume: 44119 + Math.floor(Math.random() * 5000), // ~44-49k (More dynamic)
        //         endDate: "2026-02-28T00:00:00Z", // ~12 days from now
        //         active: true,
        //         image: "https://polymarket-upload.s3.us-east-2.amazonaws.com/rojas-guilty.png", // Or generic politics
        //         outcomes: [
        //             { id: "21206-0", name: "Yes", price: 0.127 + (Math.random() * 0.01 - 0.005), volume: 11000 + Math.floor(Math.random() * 1000) },
        //             { id: "21206-1", name: "No", price: 0.873 - (Math.random() * 0.01 - 0.005), volume: 33000 + Math.floor(Math.random() * 1000) }
        //         ],
        //         clobTokenIds: ["21206-0", "21206-1"]
        //     });
        // }

        const index = parseInt(id.replace('mock-', ''), 10);
        const isValidMock = !isNaN(index);

        if (isValidMock) {
            const market = {
                id: id,
                title: `Mock Market ${index + 1}: Will Bitcoin hit $100k?`,
                description: "This is a prediction market for testing purposes. Real data could not be fetched.",
                category: index % 2 === 0 ? "Crypto" : "Politics",
                volume: 1000000 + (index * 10000) + Math.floor(Math.random() * 5000),
                endDate: new Date(Date.now() + 86400000 * 7).toISOString(),
                active: true,
                image: `https://placehold.co/400x400/1e293b/FFFFFF/png?text=${index % 2 === 0 ? 'Crypto' : 'Politics'}`,
                outcomes: [
                    { id: `${id}-0`, name: "Yes", price: 0.65 + (Math.random() * 0.05 - 0.025), volume: 5000 + Math.floor(Math.random() * 100) },
                    { id: `${id}-1`, name: "No", price: 0.35 - (Math.random() * 0.05 - 0.025), volume: 5000 + Math.floor(Math.random() * 100) }
                ],
                // Crucial for the chart to work
                clobTokenIds: [`${id}-0`, `${id}-1`]
            };
            return Response.json(market);
        }
    }

    // Live Data Fetch with Slug Support
    try {
        let fetchId = id;

        // ID Swap for Demo: Map '22862' (Old ID) to Live Bitcoin Market
        if (id === '22862') {
            fetchId = 'btc-updown-5m-1771235100';
        }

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
            clobTokenIds: allClobTokenIds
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
