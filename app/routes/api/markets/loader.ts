import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_SEARCH_URL = 'https://gamma-api.polymarket.com/search-v2';

// Simple in-memory cache for the 24h paginated fetch (avoids re-hitting Gamma on every request)
let _full24hCache: { data: any[]; ts: number } | null = null;
const FULL24H_CACHE_TTL = 30_000; // 30 seconds

// Map multiple tag variations to canonical buckets for consistent filtering and counts
const TIMEFRAME_MAP: Record<string, { label: string; slug: string }> = {
    '5-min': { label: '5 Min', slug: '5m' },
    '5m': { label: '5 Min', slug: '5m' },
    '15-min': { label: '15 Min', slug: '15m' },
    '15m': { label: '15 Min', slug: '15m' },
    '1-hour': { label: '1 Hour', slug: '1h' },
    '1h': { label: '1 Hour', slug: '1h' },
    'hourly': { label: '1 Hour', slug: '1h' },
    '4 hr': { label: '4 Hours', slug: '4h' },
    'daily': { label: 'Daily', slug: '1d' },
    '1d': { label: 'Daily', slug: '1d' },
    '1-day': { label: 'Daily', slug: '1d' },
    'weekly': { label: 'Weekly', slug: '1w' },
    '1w': { label: 'Weekly', slug: '1w' },
    '1-week': { label: 'Weekly', slug: '1w' },
    'monthly': { label: 'Monthly', slug: '1mo' },
    '1mo': { label: 'Monthly', slug: '1mo' },
    'yearly': { label: 'Yearly', slug: '1y' },
    '1y': { label: 'Yearly', slug: '1y' }
};

function toTitleCase(str: string): string {
    if (!str) return '';
    return str.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function buildTopicFilters(markets: any[], categoryFilter: string | null = null): any[] {
    const groupMap = new Map<string, {
        label: string;
        count: number;
        image?: string;
        children: Map<string, { label: string; count: number; image?: string }>;
        hasRealSubCategory: boolean;
    }>();

    const skipTags = new Set(categoryFilter ? [categoryFilter.toLowerCase()] : []);

    for (const market of markets) {
        const tags = (market.tags || []) as any[];
        const sub = market.subCategory?.toLowerCase() ?? null;

        if (sub) {
            if (!groupMap.has(sub)) {
                // Find tag info for sub if it exists in tags
                const subTag = tags.find(t => t.slug === sub);
                groupMap.set(sub, {
                    label: subTag?.label || toTitleCase(sub),
                    count: 0,
                    image: subTag?.image,
                    children: new Map(),
                    hasRealSubCategory: true
                });
            }
            const group = groupMap.get(sub)!;
            group.count++;

            const childTags = tags.filter(t => !skipTags.has(t.slug) && t.slug !== sub && !TIMEFRAME_MAP[t.slug?.toLowerCase()]);
            for (const tag of childTags) {
                if (!tag.slug) continue;
                const existing = group.children.get(tag.slug);
                if (existing) {
                    existing.count++;
                    if (!existing.image && tag.image) existing.image = tag.image;
                }
                else group.children.set(tag.slug, { label: tag.label || toTitleCase(tag.slug), count: 1, image: tag.image });
            }
        } else {
            for (const tag of tags) {
                if (!tag.slug || skipTags.has(tag.slug)) continue;
                // Skip timeframe tags — they belong in timeFilters, not topicFilters
                if (TIMEFRAME_MAP[tag.slug.toLowerCase()]) continue;
                if (!groupMap.has(tag.slug)) {
                    groupMap.set(tag.slug, {
                        label: tag.label || toTitleCase(tag.slug),
                        count: 0,
                        image: tag.image,
                        children: new Map(),
                        hasRealSubCategory: false
                    });
                }
                const group = groupMap.get(tag.slug)!;
                group.count++;
                if (!group.image && tag.image) group.image = tag.image;
            }
        }
    }

    const MIN_GROUP_COUNT = 2;
    const MIN_CHILD_COUNT = 2;

    return [...groupMap.entries()]
        .filter(([, { count }]) => count >= MIN_GROUP_COUNT)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 30)
        .map(([slug, { label, count, image, children, hasRealSubCategory }]) => ({
            label,
            slug,
            count,
            image,
            children: hasRealSubCategory
                ? [...children.entries()]
                    .filter(([, { count: cc }]) => cc >= MIN_CHILD_COUNT)
                    .sort((a, b) => b[1].count - a[1].count)
                    .map(([childSlug, { label: childLabel, count: childCount, image: childImage }]) => ({
                        label: childLabel,
                        slug: childSlug,
                        count: childCount,
                        image: childImage
                    }))
                : [],
        }));
}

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

/** Map a duration in minutes to a canonical slug (5m, 15m, 1h, 4h, 1d) */
function minutesToTimeframeSlug(minutes: number | null): string {
    if (minutes === null) return '';
    if (minutes <= 7) return '5m';
    if (minutes <= 30) return '15m';
    if (minutes <= 90) return '1h';
    if (minutes <= 300) return '4h';
    if (minutes <= 1500) return '1d';
    return '1w';
}

function parseAssetFromTitle(title: string): string {
    const match = title.match(/^(Bitcoin|Ethereum|Solana|XRP|Dogecoin|BNB|Hyperliquid|Cardano|SUI|HYPE)/i);
    return match ? match[1] : 'Unknown';
}

function matchesCategory(category: string | null, market: { category?: string; tags?: any[] }) {
    if (!category) return true;
    const lowerCategory = category.toLowerCase();
    return market.category?.toLowerCase() === lowerCategory || (market.tags || []).some(t => t.slug === lowerCategory);
}

/** Helper to identify the timeframe of an event based on its tags or title */
function getEventTimeframeSlug(event: any): string {
    const title = (event.title || event.markets?.[0]?.question || '').toLowerCase();

    // 1. Check tags
    if (event.tags && Array.isArray(event.tags)) {
        for (const tag of event.tags) {
            const slug = (tag.slug || tag).toLowerCase();
            if (TIMEFRAME_MAP[slug]) return TIMEFRAME_MAP[slug].slug;
        }
    }

    // 2. Check title duration (e.g. "5:30AM-5:35AM")
    const mins = parseTitleDurationMinutes(title);
    if (mins) return minutesToTimeframeSlug(mins);

    return '';
}

/** 
 * Checks if a market title's time range (e.g. "4:05AM-4:10AM") is currently active.
 * We'll use this as a final safety check.
 */
function isTitleTimeActive(title: string): boolean {
    const timeMatch = title.match(/(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i);

    // Handle single-time format: "April 23, 1AM ET" or "Hourly\nApril 23, 7AM ET"
    if (!timeMatch) {
        const singleMatch = title.match(/(\d{1,2})(AM|PM)\s*ET/i);
        if (singleMatch) {
            const now = new Date();
            const et = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
            const currentHour = et.getHours();
            let titleHour = parseInt(singleMatch[1], 10);
            const ampm = singleMatch[2].toUpperCase();
            if (ampm === 'PM' && titleHour !== 12) titleHour += 12;
            if (ampm === 'AM' && titleHour === 12) titleHour = 0;
            return currentHour === titleHour;
        }
        return true; // No time pattern at all — standard non-timeframe event
    }

    // Get current time in New York (ET)
    const now = new Date();
    const et = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
    const currentTotalSeconds = et.getHours() * 3600 + et.getMinutes() * 60 + et.getSeconds();

    function toMinutes(time: string, ampm: string) {
        const [h, m] = time.split(':').map(Number);
        let hours = h;
        if (ampm.toUpperCase() === 'PM' && h !== 12) hours += 12;
        if (ampm.toUpperCase() === 'AM' && h === 12) hours = 0;
        return hours * 60 + m;
    }

    const startMinutes = toMinutes(timeMatch[1], timeMatch[2]);
    let endMinutes = toMinutes(timeMatch[3], timeMatch[4]);
    if (endMinutes <= startMinutes) endMinutes += 24 * 60;

    const startSeconds = startMinutes * 60;
    const endSeconds = endMinutes * 60;

    const isActiveNow = (currentTotalSeconds >= startSeconds - 5) && (currentTotalSeconds <= endSeconds + 10);

    return isActiveNow;
}

function transformRecurringEvent(event: any) {
    const m = Array.isArray(event.markets) ? event.markets[0] : undefined;
    if (!m) return null;

    const tags: any[] = (event.tags || [])
        .map((t: any) => ({
            slug: String(t?.slug || '').toLowerCase(),
            label: t?.label || t?.slug || '',
            image: t?.image || t?.icon
        }))
        .filter((t: any) => !!t.slug);

    const outcomes = parseStringArray(m.outcomes);
    const outcomePrices = parseStringArray(m.outcomePrices);
    const clobTokenIds = parseStringArray(m.clobTokenIds);
    const title = m.question || event.title || '';
    const timeframeSlug = getEventTimeframeSlug({ ...event, title });

    return {
        id: String(m.id),
        eventId: event.id ? String(event.id) : undefined,
        slug: m.slug || event.slug,
        title: title,
        description: m.description || event.description || '',
        category: 'Crypto',
        volume: Number(m.volumeNum ?? m.volume ?? event.volume) || 0,
        endDate: m.endDate || event.endDate,
        startDate: m.startDate || m.eventStartTime || event.startDate,
        outcomes: outcomes.map((name, index) => ({
            id: `${m.id}-${index}`,
            name: name.trim() || `Outcome ${index + 1}`,
            price: Number(outcomePrices[index] || 0),
            clobTokenId: clobTokenIds[index] || null,
            percentChange: getPriceChange(m),
        })),
        active: Boolean(m.active !== false && !m.closed),
        image: event.image || m.image || m.icon,
        clobTokenIds: clobTokenIds.filter(Boolean),
        conditionId: m.conditionId || null,
        percentChange: getPriceChange(m),
        tags,
        isRecurring: true,
        asset: parseAssetFromTitle(title),
        timeframeSlug
    };
}

function transformEvent(event: any): any {
    const isMultiMarket = Array.isArray(event.markets) && event.markets.length > 1;
    let transformedOutcomes: any[] = [];

    if (isMultiMarket) {
        const validMarkets = event.markets.filter((m: any) => m.active && !m.closed);
        transformedOutcomes = validMarkets.slice(0, 4).map((m: any, idx: number) => {
            const mOutcomes = parseStringArray(m.outcomes);
            const mPrices = parseStringArray(m.outcomePrices);
            const mClobs = parseStringArray(m.clobTokenIds);
            const yesIdx = mOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
            const targetIdx = yesIdx !== -1 ? yesIdx : 0;
            return {
                id: m.id,
                name: (m.groupItemTitle || m.title || mOutcomes[targetIdx] || `Option ${idx + 1}`).trim(),
                price: Number(mPrices[targetIdx] || 0),
                clobTokenId: mClobs[targetIdx] || null,
                percentChange: getPriceChange(m)
            };
        });
    } else {
        const mainMarket = event.markets?.[0] || event;
        const mOutcomes = parseStringArray(mainMarket.outcomes);
        const mPrices = parseStringArray(mainMarket.outcomePrices);
        const mClobs = parseStringArray(mainMarket.clobTokenIds);
        transformedOutcomes = mOutcomes.map((o: string, index: number) => ({
            id: `${mainMarket.id}-${index}`,
            name: (o || '').trim() || `Outcome ${index + 1}`,
            price: Number(mPrices[index] || 0),
            clobTokenId: mClobs[index] || null,
            percentChange: getPriceChange(mainMarket)
        }));
    }

    const mainMarket = event.markets?.[0] || event;
    return {
        id: event.id,
        slug: event.slug || event.id,
        title: event.title,
        description: event.description || (event.markets && event.markets[0]?.description) || '',
        category: event.tags?.[0]?.label || 'General',
        volume: Number(event.volume) || Number(mainMarket?.volume) || 0,
        endDate: event.endDate || mainMarket?.endDate,
        startDate: event.startDate || mainMarket?.startDate,
        active: event.active,
        image: event.image,
        outcomes: transformedOutcomes,
        clobTokenIds: transformedOutcomes.map((o: any) => o.clobTokenId).filter((id: any) => !!id),
        percentChange: getPriceChange(mainMarket),
        tags: (event.tags || []).map((t: any) => ({
            slug: String(t.slug || t).toLowerCase(),
            label: t.label || t.slug || t,
            image: t.image || t.icon
        })).filter((t: any) => !!t.slug),
        subCategory: event.subCategory ?? event.sub_category ?? event.subcategory ?? null,
        timeframeSlug: getEventTimeframeSlug(event),
        isRecurring: false
    };
}

async function fetchGammaEventsPage(baseUrl: URL, offset: number, pageSize: number): Promise<any[]> {
    try {
        const url = new URL(baseUrl.toString());
        url.searchParams.set('offset', String(offset));
        url.searchParams.set('limit', String(pageSize));
        const response = await fetch(url.toString(), {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'PolymarketWeb/1.0'
            }
        });
        if (!response.ok) {
            console.warn(`Gamma API error ${response.status} for ${url.toString()}`);
            return [];
        }
        const rawData = await response.json();
        return Array.isArray(rawData) ? rawData : (rawData.events || []);
    } catch (err) {
        console.error('Failed to fetch from Gamma:', err);
        return [];
    }
}

async function fetchRecurringLiveMarkets(params: {
    limit: number;
    offset: number;
    full24h?: boolean;
}) {
    const now = new Date();
    const minEnd = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    const maxEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();


    const gammaUrl = new URL(GAMMA_API_URL);
    gammaUrl.searchParams.set('tag_slug', 'crypto-prices');
    gammaUrl.searchParams.set('end_date_min', minEnd);
    gammaUrl.searchParams.set('end_date_max', maxEnd);
    gammaUrl.searchParams.set('order', 'endDate');
    gammaUrl.searchParams.set('ascending', 'true');

    const PAGE_SIZE = 500;
    let eventsArray: any[];

    if (params.full24h) {
        if (_full24hCache && (Date.now() - _full24hCache.ts) < FULL24H_CACHE_TTL) {
            eventsArray = _full24hCache.data;
        } else {
            const firstPage = await fetchGammaEventsPage(gammaUrl, 0, PAGE_SIZE);
            eventsArray = [...firstPage];
            if (firstPage.length === PAGE_SIZE) {
                const results = await Promise.all([1, 2, 3].map(p => fetchGammaEventsPage(gammaUrl, p * PAGE_SIZE, PAGE_SIZE)));
                results.forEach(p => eventsArray.push(...p));
            }
            _full24hCache = { data: eventsArray, ts: Date.now() };
        }
    } else {
        eventsArray = await fetchGammaEventsPage(gammaUrl, 0, 500);
    }


    let markets = eventsArray
        .filter(e => /up\s+or\s+down/i.test(e.title || e.markets?.[0]?.question || ''))
        .map(transformRecurringEvent)
        .filter((m): m is NonNullable<typeof m> => m !== null && m.clobTokenIds.length > 0);

    return params.full24h ? markets : markets.slice(params.offset, params.offset + params.limit);
}

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '50');
    const offset = Number(url.searchParams.get('offset') || '0');
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const timeFilter = url.searchParams.get('timeFilter');
    const topFilter = url.searchParams.get('topFilter');

    const liveCrypto = url.searchParams.get('liveCrypto') === 'true';
    const full24h = url.searchParams.get('full24h') === 'true';
    const marketType = url.searchParams.get('marketType') || (liveCrypto ? 'recurring-live' : null);

    if (marketType === 'recurring-live') {
        const rawMarkets = await fetchRecurringLiveMarkets({ limit: 50, offset, full24h });
        const nowMs = Date.now();
        const activeMarkets = rawMarkets.filter(m => {
            if (m.endDate && new Date(m.endDate).getTime() < nowMs) return false;
            return isTitleTimeActive(m.title);
        });
        const markets = activeMarkets.slice(0, limit);
        return Response.json({
            data: markets,
            meta: { total: markets.length, hasMore: false, page: 1, limit },
        });
    }

    // recurring-pool: all upcoming slots for the next 24 h, no isTitleTimeActive filter.
    // Used by the slot-navigator to show every time window for the current poll.
    if (marketType === 'recurring-pool') {
        const rawMarkets = await fetchRecurringLiveMarkets({ limit: 500, offset: 0, full24h: true });
        const nowMs = Date.now();
        // Keep future slots only (endDate > now). No title-time filter so all
        // upcoming windows (e.g. 10:00AM, 10:05AM …) are included.
        const upcoming = rawMarkets
            .filter(m => m.endDate && new Date(m.endDate).getTime() > nowMs)
            .slice(0, limit);
        // Optionally narrow by keyword search so the caller can filter by asset.
        const q = (search || '').toLowerCase().trim();
        const filtered = q
            ? upcoming.filter(m => (m.title || '').toLowerCase().includes(q))
            : upcoming;
        return Response.json({
            data: filtered,
            meta: { total: filtered.length, hasMore: false, page: 1, limit },
        });
    }

    let gammaUrl = new URL(GAMMA_API_URL);
    if (search && search.trim()) {
        gammaUrl = new URL(GAMMA_SEARCH_URL);
        gammaUrl.searchParams.set('q', search);
        gammaUrl.searchParams.set('limit_per_type', limit.toString());
        gammaUrl.searchParams.set('page', (Math.floor(offset / limit) + 1).toString());
        gammaUrl.searchParams.set('type', 'events');
    } else {
        gammaUrl.searchParams.set('closed', 'false');
        gammaUrl.searchParams.set('limit', '1000');
        if (category) gammaUrl.searchParams.set('tag_slug', category.toLowerCase());
        gammaUrl.searchParams.set('order', 'liquidity');
        gammaUrl.searchParams.set('ascending', 'false');
    }

    try {
        let eventsArray: any[] = [];
        if (category?.toLowerCase() === 'crypto') {
            // full24h: true fetches 4 pages (up to 2000 events) so longer-timeframe markets
            // (4h, daily) aren't crowded out by the hundreds of 5-min/15-min slots on page 1.
            const recurring = await fetchRecurringLiveMarkets({
                limit: 300, offset: 0, full24h: true
            });
            eventsArray = [...recurring];
        }

        const response = await fetch(gammaUrl.toString());
        if (!response.ok) throw new Error(`Gamma API responded with ${response.status}`);
        const rawData = await response.json();
        const mainEvents = Array.isArray(rawData) ? rawData : (rawData.events || []);

        const rawAllMarkets = [...eventsArray, ...mainEvents].map(e => e.isRecurring ? e : transformEvent(e));

        const seenTokens = new Set();
        const seenKeys = new Set();
        const finalUnfilteredMarkets = rawAllMarkets.filter(m => {
            if (!m) return false;

            // 1. Check by Clob Token IDs (The most unique identifier)
            const tokens = m.clobTokenIds || [];
            if (tokens.length > 0) {
                const hasSeenToken = tokens.some((id: string) => seenTokens.has(id));
                if (hasSeenToken) return false;
            }

            const isPriceMarket = m.isRecurring || m.title?.toLowerCase().includes('up or down');
            if (isPriceMarket) {
                const nowMs = Date.now();
                // Kill stale slots from previous days (endDate already passed)
                if (m.endDate && new Date(m.endDate).getTime() < nowMs) return false;
                // Title time-of-day check keeps only the currently active window
                if (!isTitleTimeActive(m.title)) return false;
            }
            if (category && !matchesCategory(category, m)) return false;

            // 2. Fallback: Check by Title (Normalized) + Date
            // Strip special chars and extra spaces to avoid "hidden" differences
            const cleanTitle = (m.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const dateKey = `${m.startDate}-${m.endDate}`;
            const key = `${cleanTitle}|${dateKey}`;

            if (seenKeys.has(key)) return false;

            // Mark as seen
            tokens.forEach((id: string) => seenTokens.add(id));
            seenKeys.add(key);
            return true;
        });
        const timeFiltersMap: Record<string, any> = {};

        finalUnfilteredMarkets.forEach(m => {
            if (m.timeframeSlug) {
                const info = Object.values(TIMEFRAME_MAP).find(v => v.slug === m.timeframeSlug);
                if (info) {
                    if (!timeFiltersMap[info.slug]) timeFiltersMap[info.slug] = { label: info.label, slug: info.slug, count: 0 };
                    timeFiltersMap[info.slug].count++;
                }
            }
        });

        const assetFilterParam = url.searchParams.get('assetFilter');
        
        // Dynamic logic: Determine if the assetFilter parameter is a timeframe slug or an actual asset/tag
        const matchedTimeframe = assetFilterParam ? (Object.values(TIMEFRAME_MAP).find(v => v.slug === assetFilterParam.toLowerCase())?.slug) : null;
        const normalizedTimeFilter = matchedTimeframe || (timeFilter ? (TIMEFRAME_MAP[timeFilter.toLowerCase()]?.slug || TIMEFRAME_MAP[timeFilter.toLowerCase().replace(/ /g, '-')]?.slug || timeFilter.toLowerCase()) : null);
        
        // If it wasn't a timeframe, treat it as an asset filter
        const activeAssetFilter = matchedTimeframe ? null : assetFilterParam;

        const topFilterFn = (m: any) => {
            if (!topFilter || topFilter === 'all') return true;
            const title = (m.title || '').toLowerCase();
            if (topFilter === 'up-down') return /up or down/i.test(title);
            if (topFilter === 'above-below') return /\babove\b|\bbelow\b/i.test(title);
            if (topFilter === 'price-range') return /[\d,.]+[kK]?\s*[-–]\s*[\d,.]+[kK]?|\bbetween\b.*and|\brange\b/i.test(title);
            if (topFilter === 'hit-price') return /\bhit\b|\breach\b|\btouch\b/i.test(title);
            return true;
        };

        let filteredMarkets = finalUnfilteredMarkets.filter(m => {
            if (!topFilterFn(m)) return false;
            
            if (normalizedTimeFilter && normalizedTimeFilter !== 'all') {
                if (m.timeframeSlug !== normalizedTimeFilter) return false;
            }
            
            if (activeAssetFilter) {
                const lowerAsset = activeAssetFilter.toLowerCase();
                const titleMatch = m.title?.toLowerCase().includes(lowerAsset);
                const normalizedAsset = lowerAsset.replace(/ /g, '-');
                const tagMatch = m.tags?.some((t: any) => {
                    const s = typeof t === 'string' ? t : (t?.slug ?? t?.label ?? '');
                    const sl = s.toLowerCase();
                    return sl === lowerAsset || sl === normalizedAsset || sl.replace(/-/g, ' ') === lowerAsset;
                });
                const subLower = m.subCategory?.toLowerCase() ?? '';
                const subCategoryMatch = subLower === lowerAsset || subLower === normalizedAsset || subLower.replace(/-/g, ' ') === lowerAsset;
                if (!titleMatch && !tagMatch && !subCategoryMatch) return false;
            }
            return true;
        });

        filteredMarkets.sort((a, b) => (Number(b.volume) || 0) - (Number(a.volume) || 0));

        const sidebar = {
            timeFilters: Object.values(timeFiltersMap).sort((a, b) => {
                const order = ['5m', '15m', '1h', '4h', '1d', '1w', '1mo', '1y'];
                return order.indexOf(a.slug) - order.indexOf(b.slug);
            }),
            topicFilters: buildTopicFilters(finalUnfilteredMarkets.filter(topFilterFn), category),
            totalCount: finalUnfilteredMarkets.filter(topFilterFn).length
        };

        return Response.json({
            data: filteredMarkets.slice(offset, offset + limit),
            meta: {
                total: filteredMarkets.length,
                hasMore: (offset + limit) < filteredMarkets.length,
                page: Math.floor(offset / limit) + 1,
                limit
            },
            sidebar: !!category ? sidebar : { timeFilters: [], topicFilters: [], totalCount: 0 }
        });
    } catch (error) {
        return Response.json({ error: "Failed to fetch", data: [], sidebar: { timeFilters: [], topicFilters: [] } }, { status: 500 });
    }
}
