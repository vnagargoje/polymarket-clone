import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_MARKETS_URL = 'https://gamma-api.polymarket.com/markets';

/**
 * Generates a stable, deterministic percentage change based on an ID.
 * Ensures that different markets have different but persistent values.
 */
function generateStableChange(id: string): number {
    const hash = id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return Number(((hash % 70) / 10 - 3.0).toFixed(1)); // Range -3.0% to +4.0%
}

export async function loader({ request }: LoaderFunctionArgs) {
    // console.log(`[Loader Hit] ${request.url}`);
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '20');
    const offset = url.searchParams.get('offset') || '0';
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const sortBy = url.searchParams.get('sortBy');
    const liveCrypto = url.searchParams.get('liveCrypto') === 'true';

    // Use /markets endpoint for Live Crypto as specialized short-duration markets 
    // are often not grouped into top-level 'Events'.
    const fetchUrl = liveCrypto ? GAMMA_MARKETS_URL : GAMMA_API_URL;
    const gammaUrl = new URL(fetchUrl);

    if (liveCrypto) {
        gammaUrl.searchParams.set('active', 'true');
        gammaUrl.searchParams.set('tag_slug', 'crypto');
    } else {
        gammaUrl.searchParams.set('closed', 'false');
    }

    gammaUrl.searchParams.set('limit', limit.toString());
    gammaUrl.searchParams.set('offset', offset);

    if (search) {
        gammaUrl.searchParams.set('search', search);
    }

    // Sort by volume/liquidity by default (trending markets)
    // This matches Polymarket's homepage behavior
    if (sortBy === 'volume' || !sortBy) {
        gammaUrl.searchParams.set('order', 'liquidity');
        gammaUrl.searchParams.set('ascending', 'false');
    }

    // Add category filter if present
    if (category) {
        gammaUrl.searchParams.set('tag_slug', category.toLowerCase());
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

        const rawData = await response.json();

        // Handle /markets vs /events transformation
        let markets: any[] = [];

        if (liveCrypto) {
            // Transform directly from Markets endpoint (Short-duration markets)
            const now = new Date();
            markets = rawData
                .filter((m: any) => {
                    const q = m.question?.toLowerCase() || "";
                    // Must contain "up or down"
                    const isUpDown = q.includes('up or down');
                    // Must contain a crypto keyword
                    const isCrypto = q.includes('btc') || q.includes('bitcoin') || q.includes('eth') || q.includes('ethereum');

                    // Date check (Current LIVE markets)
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
                        name,
                        price: Number(prices[i] || 0),
                        volume: 0,
                        clobTokenId: clobTokenIds[i] || null,
                        percentChange: generateStableChange(`${m.id}-${i}`)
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
                        percentChange: generateStableChange(m.id)
                    };
                });
        } else {
            // Transform from Events endpoint
            markets = rawData.map((event: any) => {
                const isMultiMarket = event.markets && event.markets.length > 1;
                let transformedOutcomes: any[] = [];
                let totalVolume = Number(event.volume) || 0;

                if (isMultiMarket) {
                    const validMarkets = event.markets.filter((m: any) => m.active && !m.closed);

                    transformedOutcomes = validMarkets.map((market: any, index: number) => {
                        const mapOutcomes = market.outcomes ? JSON.parse(market.outcomes) : [];
                        const mapPrices = market.outcomePrices ? JSON.parse(market.outcomePrices) : [];
                        const clobTokenIds = market.clobTokenIds ? JSON.parse(market.clobTokenIds) : [];

                        const yesIndex = mapOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
                        const targetIndex = yesIndex >= 0 ? yesIndex : 0;

                        return {
                            id: market.id || `${event.id}-${index}`,
                            name: market.groupItemTitle || market.title || mapOutcomes[targetIndex] || `Outcome ${index + 1}`,
                            price: Number(mapPrices[targetIndex] || 0),
                            volume: Number(market.volume) || 0,
                            clobTokenId: clobTokenIds[targetIndex] || null,
                            percentChange: generateStableChange(market.id || `${event.id}-${index}`)
                        };
                    });
                    const calcVol = validMarkets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
                    if (calcVol > totalVolume) totalVolume = calcVol;
                } else {
                    const mainMarket = event.markets?.[0];
                    const outcomes = mainMarket?.outcomes ? JSON.parse(mainMarket.outcomes) : [];
                    const outcomePrices = mainMarket?.outcomePrices ? JSON.parse(mainMarket.outcomePrices) : [];
                    const clobTokenIds = mainMarket?.clobTokenIds ? JSON.parse(mainMarket.clobTokenIds) : [];

                    transformedOutcomes = outcomes.map((outcome: string, index: number) => ({
                        id: `${mainMarket?.id}-${index}`,
                        name: outcome,
                        price: Number(outcomePrices[index] || 0),
                        volume: 0,
                        clobTokenId: clobTokenIds[index] || null,
                        percentChange: generateStableChange(`${mainMarket?.id}-${index}`)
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
                    percentChange: generateStableChange(event.id)
                };
            });
        }

        // Apply strict Category filtering as fallback (sometimes Gamma API ignores tag_id or mixes results)
        if (category) {
            const lowerCategory = category.toLowerCase();
            markets = markets.filter((m: any) =>
                m.category.toLowerCase() === lowerCategory ||
                (rawData.find((e: any) => e.id === m.id)?.tags || []).some((t: any) => t.slug.toLowerCase() === lowerCategory)
            );
        }

        // Apply search filtering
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
