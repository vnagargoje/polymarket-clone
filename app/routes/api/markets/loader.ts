import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_MARKETS_URL = 'https://gamma-api.polymarket.com/markets';
const GAMMA_SEARCH_URL = 'https://gamma-api.polymarket.com/search-v2';

function getPriceChange(market: any): number {
    return Number(market.oneDayPriceChange || 0) * 100;
}

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '50');
    const offset = Number(url.searchParams.get('offset') || '0');
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const sortBy = url.searchParams.get('sortBy');
    const liveCrypto = url.searchParams.get('liveCrypto') === 'true';

    // Use Search API if query is present, otherwise use Events/Markets
    let gammaUrl: URL;
    if (search && search.trim()) {
        gammaUrl = new URL(GAMMA_SEARCH_URL);
        gammaUrl.searchParams.set('q', search);
        gammaUrl.searchParams.set('limit_per_type', limit.toString());
        // Search API uses page instead of offset
        const page = Math.floor(offset / limit) + 1;
        gammaUrl.searchParams.set('page', page.toString());
        gammaUrl.searchParams.set('type', 'events');
        gammaUrl.searchParams.set('optimized', 'true');
    } else {
        const fetchUrl = liveCrypto ? GAMMA_MARKETS_URL : GAMMA_API_URL;
        gammaUrl = new URL(fetchUrl);

        if (liveCrypto) {
            gammaUrl.searchParams.set('active', 'true');
            gammaUrl.searchParams.set('tag_slug', 'crypto');
        } else {
            gammaUrl.searchParams.set('closed', 'false');
        }

        gammaUrl.searchParams.set('limit', limit.toString());
        gammaUrl.searchParams.set('offset', offset.toString());

        // Sort by volume/liquidity by default (trending markets)
        if (sortBy === 'volume' || !sortBy) {
            gammaUrl.searchParams.set('order', 'liquidity');
            gammaUrl.searchParams.set('ascending', 'false');
        }

        if (category) {
            gammaUrl.searchParams.set('tag_slug', category.toLowerCase());
        }
    }

    try {
        const timeout = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Gamma API Timeout')), 10000);
        });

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

        const rawData = await response.json();
        let eventsArray = Array.isArray(rawData) ? rawData : (rawData.events || []);

        // Handle /markets vs /events transformation
        let markets: any[] = [];

        if (liveCrypto && !search) {
            // Transform directly from Markets endpoint (Short-duration markets)
            const now = new Date();
            markets = eventsArray
                .filter((m: any) => {
                    const q = m.question?.toLowerCase() || "";
                    const isUpDown = q.includes('up or down');
                    const isCrypto = q.includes('btc') || q.includes('bitcoin') || q.includes('eth') || q.includes('ethereum');
                    const startDate = m.startDate ? new Date(m.startDate) : null;
                    const endDate = m.endDate ? new Date(m.endDate) : null;
                    const isLive = m.active && (!startDate || startDate <= now) && (!endDate || endDate >= now);
                    return isUpDown && isCrypto && isLive;
                })
                .map((m: any) => {
                    const outcomes = m.outcomes ? (typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : m.outcomes) : [];
                    const clobTokenIds = m.clobTokenIds ? (typeof m.clobTokenIds === 'string' ? JSON.parse(m.clobTokenIds) : m.clobTokenIds) : [];
                    const prices = m.outcomePrices ? (typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : m.outcomePrices) : [];

                    const transformedOutcomes = outcomes.map((name: string, i: number) => ({
                        id: `${m.id}-${i}`,
                        name: name.trim() || `Outcome ${i + 1}`,
                        price: Number(prices[i] || 0),
                        volume: 0,
                        clobTokenId: clobTokenIds[i] || null,
                        percentChange: getPriceChange(m)
                    }));

                    return {
                        id: m.id,
                        title: m.question,
                        description: m.description || '',
                        category: m.category || 'Crypto',
                        volume: Number(m.volume) || Number(m.liquidity) || 0,
                        startDate: m.startDate,
                        endDate: m.endDate,
                        active: m.active,
                        image: m.image || m.twitterCardImage,
                        outcomes: transformedOutcomes,
                        clobTokenIds: clobTokenIds.filter((id: string) => !!id),
                        resolutionSource: m.resolutionSource,
                        rules: m.rules,
                        percentChange: getPriceChange(m)
                    };
                });
        } else {
            // Transform from Events endpoint (or Search API results which are events)
            markets = eventsArray.map((event: any) => {
                const isMultiMarket = event.markets && event.markets.length > 1;
                let transformedOutcomes: any[] = [];
                let totalVolume = Number(event.volume) || 0;

                if (isMultiMarket) {
                    const validMarkets = event.markets.filter((m: any) => m.active && !m.closed);

                    transformedOutcomes = validMarkets.map((market: any, index: number) => {
                        const mapOutcomes = market.outcomes ? (typeof market.outcomes === 'string' ? JSON.parse(market.outcomes) : market.outcomes) : [];
                        const mapPrices = market.outcomePrices ? (typeof market.outcomePrices === 'string' ? JSON.parse(market.outcomePrices) : market.outcomePrices) : [];
                        const clobTokenIds = market.clobTokenIds ? (typeof market.clobTokenIds === 'string' ? JSON.parse(market.clobTokenIds) : market.clobTokenIds) : [];

                        const yesIndex = mapOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
                        const targetIndex = yesIndex >= 0 ? yesIndex : 0;

                        return {
                            id: market.id || `${event.id}-${index}`,
                            name: (market.groupItemTitle || market.title || mapOutcomes[targetIndex] || '').trim() || `Outcome ${index + 1}`,
                            price: Number(mapPrices[targetIndex] || 0),
                            volume: Number(market.volume) || 0,
                            clobTokenId: clobTokenIds[targetIndex] || null,
                            percentChange: getPriceChange(market)
                        };
                    });
                    const calcVol = validMarkets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
                    if (calcVol > totalVolume) totalVolume = calcVol;
                } else {
                    const mainMarket = event.markets?.[0];
                    const outcomes = mainMarket?.outcomes ? (typeof mainMarket.outcomes === 'string' ? JSON.parse(mainMarket.outcomes) : mainMarket.outcomes) : [];
                    const outcomePrices = mainMarket?.outcomePrices ? (typeof mainMarket.outcomePrices === 'string' ? JSON.parse(mainMarket.outcomePrices) : mainMarket.outcomePrices) : [];
                    const clobTokenIds = mainMarket?.clobTokenIds ? (typeof mainMarket.clobTokenIds === 'string' ? JSON.parse(mainMarket.clobTokenIds) : mainMarket.clobTokenIds) : [];

                    transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                        id: `${mainMarket?.id}-${index}`,
                        name: (outcome || '').trim() || `Outcome ${index + 1}`,
                        price: Number(outcomePrices[index] || 0),
                        volume: 0,
                        clobTokenId: clobTokenIds[index] || null,
                        percentChange: getPriceChange(mainMarket || { oneDayPriceChange: 0 })
                    }));
                    totalVolume = totalVolume || Number(mainMarket?.volume) || 0;
                }

                const allClobTokenIds = transformedOutcomes
                    .map(o => o.clobTokenId)
                    .filter(id => !!id);

                return {
                    id: event.id,
                    title: event.title,
                    description: event.description || event.markets?.[0]?.description || '',
                    category: event.tags?.[0]?.label || 'General',
                    volume: totalVolume,
                    endDate: event.endDate || event.markets?.[0]?.endDate,
                    active: event.active,
                    image: event.image,
                    outcomes: transformedOutcomes,
                    clobTokenIds: allClobTokenIds,
                    resolutionSource: event.resolutionSource,
                    rules: event.rules,
                    percentChange: getPriceChange(event.markets?.[0] || event),
                };
            });
        }

        // Apply strict Category filtering only if not searching (Search API already filters)
        if (category && !search) {
            const lowerCategory = category.toLowerCase();
            markets = markets.filter((m: any) =>
                m.category.toLowerCase() === lowerCategory ||
                (eventsArray.find((e: any) => e.id === m.id)?.tags || []).some((t: any) => t.slug.toLowerCase() === lowerCategory)
            );
        }

        return Response.json({
            data: markets,
            meta: {
                total: rawData.pagination?.totalResults || markets.length,
                hasMore: rawData.pagination?.hasMore || (markets.length === limit),
                page: Math.floor(offset / limit) + 1,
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
