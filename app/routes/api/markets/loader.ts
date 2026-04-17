import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_SEARCH_URL = 'https://gamma-api.polymarket.com/search-v2';

// Simple in-memory cache for the 24h paginated fetch (avoids re-hitting Gamma on every request)
let _full24hCache: { data: any[]; ts: number } | null = null;
const FULL24H_CACHE_TTL = 30_000; // 30 seconds

function getPriceChange(market: any): number {
    return Number(market.oneDayPriceChange || 0) * 100;
}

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

function includesSearchTerm(search: string | null, source: any) {
    if (!search) return true;
    const term = search.trim().toLowerCase();
    if (!term) return true;

    const values = [
        source?.question,
        source?.title,
        source?.slug,
        source?.description,
        ...(Array.isArray(source?.tags) ? source.tags.map((tag: any) => tag?.label || tag?.slug) : []),
        ...((Array.isArray(source?.markets) ? source.markets : []).flatMap((m: any) => [
            m?.question,
            m?.slug,
        ])),
    ]
        .filter(Boolean)
        .map((entry) => String(entry).toLowerCase());

    return values.some((entry) => entry.includes(term));
}

/** Parse the slot duration from the title time range, e.g. "5:30AM-5:35AM" → 5 */
function parseTitleDurationMinutes(title: string): number | null {
    const timeMatch = title.match(/(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i);
    if (!timeMatch) return null;
    function toMinutes(time: string, ampm: string) {
        const [h, m] = time.split(':').map(Number);
        let hours = h;
        if (ampm.toUpperCase() === 'PM' && h !== 12) hours += 12;
        if (ampm.toUpperCase() === 'AM' && h === 12) hours = 0;
        return hours * 60 + m;
    }
    const startMin = toMinutes(timeMatch[1], timeMatch[2]);
    let endMin = toMinutes(timeMatch[3], timeMatch[4]);
    if (endMin <= startMin) endMin += 24 * 60;
    return endMin - startMin;
}

/** Normalise a raw duration into one of the standard buckets (5, 15, 240+) */
function normaliseDuration(minutes: number | null): number {
    if (minutes === null) return 5;
    if (minutes <= 7) return 5;
    if (minutes <= 30) return 15;
    return 1440; // "1 Day" bucket (actual slot may be 4h or longer)
}

/** Extract the crypto asset name from a title. */
function parseAssetFromTitle(title: string): string {
    const match = title.match(/^(Bitcoin|Ethereum|Solana|XRP|Dogecoin|BNB|Hyperliquid|Cardano|SUI|HYPE)/i);
    return match ? match[1] : 'Unknown';
}

function matchesCategory(category: string | null, market: { category?: string; tags?: string[] }) {
    if (!category) return true;
    const lowerCategory = category.toLowerCase();
    return market.category?.toLowerCase() === lowerCategory || (market.tags || []).includes(lowerCategory);
}

/**
 * Transform a Gamma /events item (with nested markets[]) into our recurring market shape.
 * Each event typically contains exactly one market for recurring crypto contracts.
 */
function transformRecurringEvent(event: any) {
    const m = Array.isArray(event.markets) ? event.markets[0] : undefined;
    if (!m) return null;

    const series = (Array.isArray(event.series) ? event.series[0] : undefined)
        || (Array.isArray(m.series) ? m.series[0] : undefined);

    const tags: string[] = (event.tags || [])
        .map((t: any) => String(t?.slug || '').toLowerCase())
        .filter(Boolean);

    const outcomes = parseStringArray(m.outcomes);
    const outcomePrices = parseStringArray(m.outcomePrices);
    const clobTokenIds = parseStringArray(m.clobTokenIds);

    // Duration parsed from title (the authoritative source)
    const titleDuration = parseTitleDurationMinutes(m.question || event.title || '');
    const durationBucket = normaliseDuration(titleDuration);

    return {
        id: String(m.id),
        eventId: event.id ? String(event.id) : undefined,
        slug: m.slug || event.slug,
        title: m.question || event.title,
        description: m.description || event.description || '',
        category: 'Crypto',
        volume: Number(m.volumeNum ?? m.volume ?? m.liquidityNum ?? m.liquidity ?? event.volume) || 0,
        volume24h: Number(event.volume24hr ?? m.volume24hr ?? m.volume24hrClob) || undefined,
        liquidity: Number(m.liquidityNum ?? m.liquidityClob ?? m.liquidity) || 0,
        startDate: m.startDate || m.eventStartTime || event.startDate,
        endDate: m.endDate || event.endDate,
        outcomes: outcomes.map((name, index) => ({
            id: `${m.id}-${index}`,
            name: name.trim() || `Outcome ${index + 1}`,
            price: Number(outcomePrices[index] || 0),
            volume: 0,
            clobTokenId: clobTokenIds[index] || null,
            percentChange: getPriceChange(m),
        })),
        active: Boolean(m.active !== false && !m.closed),
        image: event.image || m.image || m.icon,
        clobTokenIds: clobTokenIds.filter(Boolean),
        conditionId: m.conditionId || null,
        resolutionSource: m.resolutionSource || event.resolutionSource,
        rules: m.rules || event.rules,
        percentChange: getPriceChange(m),
        commentCount: Number(event.commentCount || 0),
        tags,
        isRecurring: true,
        acceptingOrders: m.acceptingOrders !== false,
        seriesSlug: series?.slug || series?.ticker,
        updatedAt: m.updatedAt || event.updatedAt,
        // Extra recurring-specific fields
        asset: parseAssetFromTitle(m.question || event.title || ''),
        durationMinutes: titleDuration,
        durationBucket,
    };
}

/** Fetch a single page of events from Gamma. Returns the raw event array. */
async function fetchGammaEventsPage(baseUrl: URL, offset: number, pageSize: number): Promise<any[]> {
    const url = new URL(baseUrl.toString());
    url.searchParams.set('offset', String(offset));
    url.searchParams.set('limit', String(pageSize));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(url.toString(), {
        headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' },
        signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) throw new Error(`Gamma API responded with ${response.status}`);
    const rawData = await response.json();
    return Array.isArray(rawData) ? rawData : (rawData.events || []);
}

/** Fetch live recurring crypto markets from the Gamma /events endpoint. */
async function fetchRecurringLiveMarkets(params: {
    limit: number;
    offset: number;
    search: string | null;
    category: string | null;
    full24h?: boolean;
}) {
    // Use current time (minus 2-min buffer) so we only get markets that haven't ended yet
    const minEnd = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const gammaUrl = new URL(GAMMA_API_URL);
    gammaUrl.searchParams.set('tag_slug', 'crypto-prices');
    gammaUrl.searchParams.set('active', 'true');
    gammaUrl.searchParams.set('closed', 'false');
    gammaUrl.searchParams.set('end_date_min', minEnd);
    // Sort by endDate ascending so current/soonest-ending markets come first
    gammaUrl.searchParams.set('order', 'endDate');
    gammaUrl.searchParams.set('ascending', 'true');

    if (params.full24h) {
        // Cap at 24 hours from now
        const maxEnd = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        gammaUrl.searchParams.set('end_date_max', maxEnd);
    }

    const PAGE_SIZE = 500;
    let eventsArray: any[];

    if (params.full24h) {
        // Check in-memory cache first
        if (_full24hCache && (Date.now() - _full24hCache.ts) < FULL24H_CACHE_TTL) {
            eventsArray = _full24hCache.data;
        } else {
            // Fetch first page to determine total, then remaining pages in parallel
            const firstPage = await fetchGammaEventsPage(gammaUrl, 0, PAGE_SIZE);
            eventsArray = [...firstPage];

            if (firstPage.length === PAGE_SIZE) {
                // More pages likely exist — fetch remaining pages in parallel
                const MAX_PAGES = 7; // 7 × 500 = 3500, enough for 24h across all assets
                const parallelFetches = [];
                for (let page = 1; page < MAX_PAGES; page++) {
                    parallelFetches.push(fetchGammaEventsPage(gammaUrl, page * PAGE_SIZE, PAGE_SIZE));
                }
                const results = await Promise.all(parallelFetches);
                for (const pageData of results) {
                    eventsArray.push(...pageData);
                    if (pageData.length < PAGE_SIZE) break; // Last page
                }
            }
            _full24hCache = { data: eventsArray, ts: Date.now() };
        }
    } else {
        // Default: single page for the home feed
        const pageData = await fetchGammaEventsPage(gammaUrl, 0, 200);
        eventsArray = pageData;
    }

    // Transform events → market objects, filter for up/down contracts
    const markets = eventsArray
        .filter((event: any) => {
            const title = (event.title || event.markets?.[0]?.question || '').toLowerCase();
            return /up\s+or\s+down/.test(title);
        })
        .map(transformRecurringEvent)
        .filter((m): m is NonNullable<typeof m> => m !== null)
        .filter((m) => m.clobTokenIds.length > 0)
        .filter((m) => includesSearchTerm(params.search, m))
        .filter((m) => matchesCategory(params.category, m));

    // Sort: soonest endDate first, then by liquidity
    markets.sort((a, b) => {
        const endA = a.endDate ? new Date(a.endDate).getTime() : Number.MAX_SAFE_INTEGER;
        const endB = b.endDate ? new Date(b.endDate).getTime() : Number.MAX_SAFE_INTEGER;
        if (endA !== endB) return endA - endB;
        return (b.liquidity || 0) - (a.liquidity || 0);
    });

    return params.full24h ? markets : markets.slice(params.offset, params.offset + params.limit);
}

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '50');
    const offset = Number(url.searchParams.get('offset') || '0');
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const sortBy = url.searchParams.get('sortBy');
    const liveCrypto = url.searchParams.get('liveCrypto') === 'true';
    const full24h = url.searchParams.get('full24h') === 'true';
    const marketType = url.searchParams.get('marketType') || (liveCrypto ? 'recurring-live' : null);
    const isRecurringLiveFeed = marketType === 'recurring-live';

    // Use Search API if query is present, otherwise use Events/Markets
    let gammaUrl: URL;
    if (search && search.trim() && !isRecurringLiveFeed) {
        gammaUrl = new URL(GAMMA_SEARCH_URL);
        gammaUrl.searchParams.set('q', search);
        gammaUrl.searchParams.set('limit_per_type', limit.toString());
        // Search API uses page instead of offset
        const page = Math.floor(offset / limit) + 1;
        gammaUrl.searchParams.set('page', page.toString());
        gammaUrl.searchParams.set('type', 'events');
        gammaUrl.searchParams.set('optimized', 'true');
    } else if (!isRecurringLiveFeed) {
        gammaUrl = new URL(GAMMA_API_URL);
        gammaUrl.searchParams.set('closed', 'false');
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
        // ── Recurring-live feed: dedicated fetch path ──
        if (isRecurringLiveFeed) {
            const markets = await fetchRecurringLiveMarkets({ limit, offset, search, category, full24h });
            return Response.json({
                data: markets,
                meta: { total: markets.length, hasMore: false, page: 1, limit },
            });
        }

        const timeout = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Gamma API Timeout')), 10000);
        });

        const response = await Promise.race([
            fetch(gammaUrl!.toString(), {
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

        // Handle /events transformation
        let markets: any[] = [];

        {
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
                    slug: event.slug,
                    title: event.title,
                    description: event.description || event.markets?.[0]?.description || '',
                    category: event.tags?.[0]?.label || 'General',
                    volume: totalVolume,
                    startDate: event.startDate || event.markets?.[0]?.startDate,
                    endDate: event.endDate || event.markets?.[0]?.endDate,
                    active: event.active,
                    image: event.image,
                    outcomes: transformedOutcomes,
                    clobTokenIds: allClobTokenIds,
                    resolutionSource: event.resolutionSource,
                    rules: event.rules,
                    percentChange: getPriceChange(event.markets?.[0] || event),
                    tags: (event.tags || []).map((tag: any) => String(tag.slug || '').toLowerCase()).filter(Boolean),
                    updatedAt: event.updatedAt,
                };
            });
        }

        // Apply strict Category filtering only if not searching (Search API already filters)
        if (category && !search) {
            markets = markets.filter((market: any) => matchesCategory(category, market));
        }

        return Response.json({
            data: markets,
            meta: {
                total: isRecurringLiveFeed ? markets.length : (rawData.pagination?.totalResults || markets.length),
                hasMore: isRecurringLiveFeed ? false : (rawData.pagination?.hasMore || (markets.length === limit)),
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
