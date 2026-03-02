import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';

// Mock data generator for fallback
const generateMockMarkets = (count: number) => {
    const heroMarkets = [
        {}
        // {
        //     id: '32228',
        //     title: "Balance of Power: 2026 Midterms",
        //     description: "Hero Market for 2026 Midterms",
        //     category: "Politics",
        //     volume: 2368309 + Math.floor(Math.random() * 10000),
        //     endDate: "2026-11-03T00:00:00Z",
        //     active: true,
        //     image: "https://polymarket-upload.s3.us-east-2.amazonaws.com/balance-of-power-2026.png",
        //     outcomes: [
        //         { id: "32228-0", name: "R Senate", price: 0.46 }, // Simplified for Card
        //         { id: "32228-1", name: "D Sweep", price: 0.38 }
        //     ]
        // },
        // {
        //     id: '32229',
        //     title: "How much revenue will the U.S. raise from tariffs in 2025?",
        //     description: "Hero Market for Tariff Revenue",
        //     category: "Finance",
        //     volume: 7355634 + Math.floor(Math.random() * 50000),
        //     endDate: "2026-02-28T00:00:00Z",
        //     active: true,
        //     image: "https://placehold.co/400x400/16a34a/FFFFFF/png?text=$",
        //     outcomes: [
        //         { id: "32229-0", name: "<$100b", price: 0.89 },
        //         { id: "32229-1", name: "$100-200b", price: 0.02 }
        //     ]
        // }
    ];

    const generated = Array.from({ length: count }).map((_, i) => ({
        id: `mock-${i}`,
        title: `Mock Market ${i + 1}: Will Bitcoin hit $100k?`,
        description: "This is a prediction market for testing purposes.",
        category: i % 2 === 0 ? "Crypto" : "Politics",
        volume: Math.floor(Math.random() * 1000000),
        endDate: new Date(Date.now() + 86400000 * 7).toISOString(),
        active: true,
        image: `https://placehold.co/400x400/1e293b/FFFFFF/png?text=${i % 2 === 0 ? 'Crypto' : 'Politics'}`,
        outcomes: [
            { id: `mock-${i}-0`, name: "Yes", price: 0.65, volume: 5000 },
            { id: `mock-${i}-1`, name: "No", price: 0.35, volume: 5000 }
        ]
    }));

    return [...heroMarkets, ...generated];
};

export async function loader({ request }: LoaderFunctionArgs) {
    // console.log(`[Loader Hit] ${request.url}`);
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '20');
    const offset = url.searchParams.get('offset') || '0';
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const sortBy = url.searchParams.get('sortBy');

    // Construct Gamma API URL
    const gammaUrl = new URL(GAMMA_API_URL);
    gammaUrl.searchParams.set('closed', 'false');
    gammaUrl.searchParams.set('limit', limit.toString());
    gammaUrl.searchParams.set('offset', offset);

    // Sort by volume/liquidity by default (trending markets)
    // This matches Polymarket's homepage behavior
    if (sortBy === 'volume' || !sortBy) {
        gammaUrl.searchParams.set('order', 'liquidity');
        gammaUrl.searchParams.set('ascending', 'false');
    }

    // Add category filter if present
    if (category) {
        // Map our category names to Polymarket tag slugs
        const tagMap: Record<string, string> = {
            'politics': 'politics',
            'crypto': 'crypto',
            'sports': 'sports',
            'pop-culture': 'pop-culture',
            'finance': 'finance',
            'climate-science': 'climate-science',
            'economy': 'economy',
            'tech': 'tech'
        };

        const tagSlug = tagMap[category.toLowerCase()];
        if (tagSlug) {
            gammaUrl.searchParams.set('tag', tagSlug);
        }
    }

    try {
        // Create a timeout promise
        const timeout = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Gamma API Timeout')), 8000); // 8s timeout for backend fetch
        });

        // Race fetching against timeout
        const response = await Promise.race([
            fetch(gammaUrl.toString(), {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': 'PolymarketWeb/1.0'
                }
            }),
            timeout
        ]) as Response;

        if (!response.ok) {
            throw new Error(`Gamma API responded with ${response.status}`);
        }

        const data = await response.json();

        // Transform Gamma Events
        let markets = data.map((event: any) => {
            const isMultiMarket = event.markets && event.markets.length > 1;
            let transformedOutcomes: any[] = [];
            let totalVolume = Number(event.volume) || 0;

            if (isMultiMarket) {
                transformedOutcomes = event.markets.map((market: any, index: number) => {
                    const mapOutcomes = market.outcomes ? JSON.parse(market.outcomes) : [];
                    const mapPrices = market.outcomePrices ? JSON.parse(market.outcomePrices) : [];

                    const yesIndex = mapOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
                    const targetIndex = yesIndex >= 0 ? yesIndex : 0;

                    return {
                        id: market.id || `${event.id}-${index}`,
                        name: market.groupItemTitle || market.title || mapOutcomes[targetIndex] || `Outcome ${index + 1}`,
                        price: Number(mapPrices[targetIndex] || 0),
                        volume: Number(market.volume) || 0,
                    };
                });
                const calcVol = event.markets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
                if (calcVol > totalVolume) totalVolume = calcVol;
            } else {
                const mainMarket = event.markets?.[0];
                const outcomes = mainMarket?.outcomes ? JSON.parse(mainMarket.outcomes) : [];
                const outcomePrices = mainMarket?.outcomePrices ? JSON.parse(mainMarket.outcomePrices) : [];

                transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                    id: `${mainMarket?.id}-${index}`,
                    name: outcome,
                    price: Number(outcomePrices[index] || 0),
                    volume: 0
                }));
                totalVolume = totalVolume || Number(mainMarket?.volume) || 0;
            }

            return {
                id: event.id,
                title: event.title,
                description: event.description || event.markets?.[0]?.description || '',
                category: event.tags?.[0]?.label || 'General',
                volume: totalVolume,
                endDate: event.endDate || event.markets?.[0]?.endDate,
                active: event.active,
                image: event.image,
                outcomes: transformedOutcomes
            };
        });

        // Apply fallback manual filtering if API didn't filter strictly (or for search which we didn't pass)
        if (search) {
            const lowerSearch = search.toLowerCase();
            markets = markets.filter((m: any) =>
                m.title.toLowerCase().includes(lowerSearch) ||
                m.description.toLowerCase().includes(lowerSearch)
            );
        }

        return Response.json({
            data: markets,
            meta: {
                total: markets.length,
                page: 1,
                limit: limit
            }
        });

    } catch (error) {
        console.error('Error fetching from Gamma API, falling back to mock data:', error);

        // FALLBACK TO MOCK DATA
        let mockMarkets = generateMockMarkets(Math.max(limit, 50)); // Generate more to allow filtering

        // Filter Mock Data
        // if (category) {
        //     mockMarkets = mockMarkets.filter(m => m.category.toLowerCase() === category.toLowerCase());
        // }

        // if (search) {
        //     const lowerSearch = search.toLowerCase();
        //     mockMarkets = mockMarkets.filter(m =>
        //         m.title.toLowerCase().includes(lowerSearch) ||
        //         m.description.toLowerCase().includes(lowerSearch)
        //     );
        // }

        // Apply pagination to filtered results
        const startIndex = Number(offset);
        const paginatedMockMarkets = mockMarkets.slice(startIndex, startIndex + limit);

        return Response.json({
            data: paginatedMockMarkets,
            meta: {
                total: mockMarkets.length,
                page: 1,
                limit: limit
            }
        });
    }
}
