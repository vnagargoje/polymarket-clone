import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';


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
                // Filter out placeholder outcomes like 'Driver E' or 'Club C' that are inactive or closed
                const validMarkets = event.markets.filter((m: any) => m.active && !m.closed);

                transformedOutcomes = validMarkets.map((market: any, index: number) => {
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
                const calcVol = validMarkets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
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
        console.error('Error fetching from Gamma API:', error);

        return new Response(JSON.stringify({
            error: "Failed to fetch market data from Gamma API",
            details: error instanceof Error ? error.message : "Unknown error"
        }), {
            status: 500,
            headers: {
                "Content-Type": "application/json"
            }
        });
    }
}
