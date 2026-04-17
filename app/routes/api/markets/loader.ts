import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';
const GAMMA_SEARCH_URL = 'https://gamma-api.polymarket.com/search-v2';

// Tags that represent timeframes (used to classify discovered tags)
const TIME_KEYWORDS = [
    'daily', 'weekly', 'monthly', 'yearly', 'pre-market', 'etf',
    '5-min', '15-min', '1-hour', '4-hour', '4-hours', 'daily-close',
    '5m', '15m', '1h', '4h', '1d'
];

// Tag Aliases to merge different representations of the same league/topic
const TAG_ALIASES: Record<string, string> = {
    'indian-premier-league': 'ipl',
    'international-cricket': 'international',
    'pakistan-super-league': 'psl'
};

function getPriceChange(market: any): number {
    return Number(market.oneDayPriceChange || 0) * 100;
}

function isTimeTag(slug: string, label: string): boolean {
    const s = slug.toLowerCase();
    const l = label.toLowerCase();
    return TIME_KEYWORDS.some(k => s.includes(k) || l.includes(k));
}

/** Check if an event matches a given tag filter (by label or slug) */
function eventMatchesTag(event: any, filterValue: string): boolean {
    if (!event.tags || !Array.isArray(event.tags)) return false;
    const lower = filterValue.toLowerCase();
    const target = TAG_ALIASES[lower] || lower;
    return event.tags.some((t: any) => {
        const s = t.slug?.toLowerCase();
        const l = t.label?.toLowerCase();
        return s === target || l === target || (TAG_ALIASES[s] === target);
    });
}

/** Transform a raw Gamma event into our card format */
function transformEvent(event: any): any {
    const isMultiMarket = Array.isArray(event.markets) && event.markets.length > 1;
    let transformedOutcomes: any[] = [];
    let totalVolume = Number(event.volume) || 0;

    if (isMultiMarket) {
        transformedOutcomes = event.markets
            .filter((m: any) => m.active && !m.closed)
            .map((m: any, idx: number) => {
                const mOutcomes = parseJsonField(m.outcomes);
                const mPrices = parseJsonField(m.outcomePrices);
                const mClobs = parseJsonField(m.clobTokenIds);

                const yesIdx = mOutcomes.findIndex((o: string) => o.toLowerCase() === 'yes');
                const targetIdx = yesIdx !== -1 ? yesIdx : 0;
                const label = (m.groupItemTitle || m.title || mOutcomes[targetIdx] || `Option ${idx + 1}`).trim();

                return {
                    id: m.id,
                    name: label,
                    price: Number(mPrices[targetIdx] || 0),
                    volume: Number(m.volume) || 0,
                    clobTokenId: mClobs[targetIdx] || null,
                    percentChange: getPriceChange(m)
                };
            });

        const summedVolume = event.markets.reduce((acc: number, m: any) => acc + (Number(m.volume) || 0), 0);
        if (summedVolume > totalVolume) totalVolume = summedVolume;
    } else {
        const mainMarket = event.markets?.[0] || event;
        const mOutcomes = parseJsonField(mainMarket.outcomes);
        const mPrices = parseJsonField(mainMarket.outcomePrices);
        const mClobs = parseJsonField(mainMarket.clobTokenIds);

        transformedOutcomes = mOutcomes.map((o: string, index: number) => ({
            id: `${mainMarket.id}-${index}`,
            name: (o || '').trim() || `Outcome ${index + 1}`,
            price: Number(mPrices[index] || 0),
            volume: 0,
            clobTokenId: mClobs[index] || null,
            percentChange: getPriceChange(mainMarket)
        }));
        if (!totalVolume) totalVolume = Number(mainMarket?.volume) || 0;
    }

    return {
        id: event.id,
        slug: event.slug || event.id,
        title: event.title,
        description: event.description || event.markets?.[0]?.description || '',
        category: event.tags?.[0]?.label || 'General',
        volume: totalVolume,
        endDate: event.endDate || event.markets?.[0]?.endDate,
        startDate: event.startDate || event.markets?.[0]?.startDate,
        eventStartTime: event.eventStartTime,
        active: event.active,
        image: event.image,
        outcomes: transformedOutcomes,
        clobTokenIds: transformedOutcomes.map((o: any) => o.clobTokenId).filter((id: any) => !!id),
        resolutionSource: event.resolutionSource,
        rules: event.rules,
        percentChange: getPriceChange(event.markets?.[0] || event),
        tags: Array.isArray(event.tags) ? event.tags.map((t: any) => ({
            label: t.label, slug: t.slug, image: t.image || t.icon
        })) : []
    };
}

function parseJsonField(field: any): any[] {
    if (!field) return [];
    if (Array.isArray(field)) return field;
    if (typeof field === 'string') {
        try { return JSON.parse(field); } catch { return []; }
    }
    return [];
}

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') || '36');
    const offset = Number(url.searchParams.get('offset') || '0');
    const search = url.searchParams.get('search');
    const category = url.searchParams.get('category');
    const sortBy = url.searchParams.get('sortBy');
    const timeFilter = url.searchParams.get('timeFilter');
    const assetFilter = url.searchParams.get('assetFilter');

    if (search && search.trim()) {
        return handleSearch(search, limit, offset);
    }

    try {
        const gammaUrl = new URL(GAMMA_API_URL);
        gammaUrl.searchParams.set('closed', 'false');

        if (sortBy === 'volume' || !sortBy) {
            gammaUrl.searchParams.set('order', 'liquidity');
            gammaUrl.searchParams.set('ascending', 'false');
        }

        const needsSidebar = !!category;
        let allEvents: any[] = [];

        if (needsSidebar) {
            const pageSizes = 500;
            const numPages = 10; // 7500 markets deep fetch to ensure we hit all sports leagues

            const fetchPromises = Array.from({ length: numPages }).map((_, i) => {
                const pageUrl = new URL(GAMMA_API_URL);
                pageUrl.searchParams.set('closed', 'false');
                pageUrl.searchParams.set('limit', pageSizes.toString());
                pageUrl.searchParams.set('offset', (i * pageSizes).toString());
                pageUrl.searchParams.set('tag_slug', category!.toLowerCase());

                if (sortBy === 'volume' || !sortBy) {
                    pageUrl.searchParams.set('order', 'liquidity');
                    pageUrl.searchParams.set('ascending', 'false');
                }

                return fetch(pageUrl.toString(), {
                    headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
                }).then(res => res.ok ? res.json() : []).then(data => Array.isArray(data) ? data : (data.events || [])).catch(() => []);
            });

            // PARALLEL: Fetch Category Hierarchy and Market Data at the same time
            const [hierarchyData, results] = await Promise.all([
                getCategoryHierarchy(),
                Promise.all(fetchPromises)
            ]);

            allEvents = results.flat();

            // ── DYNAMIC HIERARCHY DISCOVERY ──
            const parentMap = hierarchyData.childToParent;
            const DYNAMIC_TOP_LEVEL_CATEGORIES = hierarchyData.topLevelSlugs;

            const timeFiltersMap: Record<string, any> = {};
            const topicFiltersMap: Record<string, any> = {};

            // ── DYNAMIC CO-OCCURRENCE DISCOVERY ──
            const coOccurrenceMap: Record<string, string> = {};
            const activeCategorySlug = category!.toLowerCase();

            allEvents.forEach((event: any) => {
                if (!event?.tags || !Array.isArray(event.tags)) return;

                // Identify potential "Internal Parents" for this event (e.g. Soccer for an EPL event)
                const majorTags = event.tags.map((t: any) => t.slug?.toLowerCase())
                    .filter((s: string) => s && s !== activeCategorySlug && (parentMap[s] === activeCategorySlug || DYNAMIC_TOP_LEVEL_CATEGORIES.includes(s)));

                const potentialParent = majorTags[0];

                event.tags.forEach((tag: any) => {
                    const rawSlug = tag.slug?.toLowerCase();
                    const slug = TAG_ALIASES[rawSlug] || rawSlug;
                    const label = slug === 'ipl' ? 'IPL' : tag.label;

                    // Filter out the active category itself and very generic backend tags
                    if (!slug || !label || slug === activeCategorySlug || slug === 'hide-from-new') return;

                    // Category Guard: Filter out other top-level categories that aren't the active one (DYNAMIC)
                    if (DYNAMIC_TOP_LEVEL_CATEGORIES.includes(slug) && slug !== activeCategorySlug) return;

                    if (isTimeTag(slug, label)) {
                        if (!timeFiltersMap[slug]) timeFiltersMap[slug] = { label, slug, count: 0, image: tag.image || tag.icon };
                        timeFiltersMap[slug].count++;
                    } else {

                        // Priority: 1. Official API Parent, 2. Dynamic Co-occurrence Parent
                        let parentSlug = parentMap[slug] || coOccurrenceMap[slug] || null;

                        // If this is a niche tag and we found a major tag on the same event, map it (temporarily)
                        // ONLY IF the potentialParent is NOT a blocked top-level category!
                        const illegalPotentialParent = DYNAMIC_TOP_LEVEL_CATEGORIES.includes(potentialParent) && potentialParent !== activeCategorySlug;
                        if (!parentSlug && potentialParent && potentialParent !== slug && !illegalPotentialParent) {
                            coOccurrenceMap[slug] = potentialParent;
                            parentSlug = potentialParent;
                        }

                        // Strict Leaky-Guard: Filter out sub-topics that belong to OTHER top-level categories.
                        // (Now runs AFTER we resolve dynamic parents to catch anything that snuck in)
                        if (parentSlug && DYNAMIC_TOP_LEVEL_CATEGORIES.includes(parentSlug) && parentSlug !== activeCategorySlug) {
                            return;
                        }

                        if (!topicFiltersMap[slug]) {
                            topicFiltersMap[slug] = { label, slug, count: 0, volume: 0, image: tag.image || tag.icon, parentSlug };
                        }
                        topicFiltersMap[slug].count++;
                        topicFiltersMap[slug].volume += Number(event.volume) || 0;
                    }
                });
            });

            const timeFilters = Object.values(timeFiltersMap).sort((a: any, b: any) => b.count - a.count);
            const flatTopics = Object.values(topicFiltersMap).sort((a: any, b: any) => b.count - a.count || b.volume - a.volume);

            const parentGroups: Record<string, any> = {};
            const standalone: any[] = [];
            const slugToLabel: Record<string, string> = {};

            flatTopics.forEach(t => slugToLabel[t.slug] = t.label);

            flatTopics.forEach((t: any) => {
                let finalParentSlug = t.parentSlug || coOccurrenceMap[t.slug];
                if (finalParentSlug === activeCategorySlug) finalParentSlug = null;

                if (finalParentSlug && finalParentSlug !== activeCategorySlug) {
                    if (!parentGroups[finalParentSlug]) {
                        parentGroups[finalParentSlug] = {
                            label: slugToLabel[finalParentSlug] || (finalParentSlug.charAt(0).toUpperCase() + finalParentSlug.slice(1).replace(/-/g, ' ')),
                            slug: finalParentSlug,
                            count: 0,
                            children: []
                        };
                    }
                    parentGroups[finalParentSlug].children.push(t);
                    // DELIBERATELY REMOVED: parentGroups[finalParentSlug].count += t.count;
                    // The parent count will be directly set by the standalone loop since the API already gives the true sum.
                } else {
                    standalone.push(t);
                }
            });

            // Merge parents and remove them from standalone
            const finalStandalone = standalone.filter(s => {
                if (parentGroups[s.slug]) {
                    parentGroups[s.slug].label = s.label;
                    parentGroups[s.slug].count = s.count; // Use the exact API count instead of summing children
                    return false;
                }
                return true;
            });

            const groupedTopics = [
                ...Object.values(parentGroups).sort((a: any, b: any) => b.count - a.count),
                ...finalStandalone.slice(0, 20)
            ];

            // ── APPLY SUB-TOPIC FILTERING ──
            let filteredEvents = allEvents;
            if (category && category.toLowerCase() !== activeCategorySlug) {
                filteredEvents = allEvents.filter(e => eventMatchesTag(e, category));
            }

            if (timeFilter && timeFilter !== 'All') {
                filteredEvents = filteredEvents.filter((e: any) => eventMatchesTag(e, timeFilter));
            }

            if (assetFilter && assetFilter !== 'All') {
                filteredEvents = filteredEvents.filter((e: any) => eventMatchesTag(e, assetFilter));
            }

            return Response.json({
                data: filteredEvents.slice(offset, offset + limit).map(transformEvent),
                meta: {
                    total: filteredEvents.length,
                    hasMore: (offset + limit) < filteredEvents.length,
                    page: Math.floor(offset / limit) + 1,
                    limit: limit
                },
                sidebar: {
                    timeFilters,
                    topicFilters: groupedTopics,
                    totalCount: allEvents.length
                }
            });

        } else {
            gammaUrl.searchParams.set('limit', limit.toString());
            gammaUrl.searchParams.set('offset', offset.toString());
            const response = await fetch(gammaUrl.toString(), {
                headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
            });
            if (!response.ok) throw new Error(`Gamma API responded with ${response.status}`);
            const rawEvents = await response.json();
            const events = Array.isArray(rawEvents) ? rawEvents : (rawEvents.events || []);
            return Response.json({
                data: events.map(transformEvent),
                meta: { total: events.length, hasMore: events.length >= limit, page: 1, limit },
                sidebar: { timeFilters: [], topicFilters: [], totalCount: 0 }
            });
        }
    } catch (error) {
        console.error('Error fetching market data:', error);
        return new Response(JSON.stringify({
            error: "Failed to fetch market data",
            data: [],
            meta: { total: 0, hasMore: false, page: 1, limit },
            sidebar: { timeFilters: [], topicFilters: [], totalCount: 0 }
        }), { status: 500 });
    }
}

let categoryCache: any = null;
let lastHierarchyUpdate = 0;

async function getCategoryHierarchy() {
    if (categoryCache && Date.now() - lastHierarchyUpdate < 1000 * 60 * 60) return categoryCache;
    try {
        const res = await fetch('https://gamma-api.polymarket.com/categories', {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });
        if (!res.ok) return { childToParent: {}, topLevelSlugs: [] };

        const categories = await res.json();
        const idToSlug: Record<string, string> = {};
        const childToParent: Record<string, string> = {};
        const topLevelSlugs: string[] = [];

        categories.forEach((cat: any) => idToSlug[cat.id] = cat.slug);

        categories.forEach((cat: any) => {
            if (cat.parentCategory) {
                const parentSlug = idToSlug[cat.parentCategory];
                if (parentSlug) childToParent[cat.slug] = parentSlug;
            } else {
                topLevelSlugs.push(cat.slug);
            }
        });

        categoryCache = { childToParent, topLevelSlugs };
        lastHierarchyUpdate = Date.now();
        return categoryCache;
    } catch (e) {
        return categoryCache || { childToParent: {}, topLevelSlugs: [] };
    }
}

async function handleSearch(search: string, limit: number, offset: number) {
    try {
        const gammaUrl = new URL(GAMMA_SEARCH_URL);
        gammaUrl.searchParams.set('q', search);
        gammaUrl.searchParams.set('limit_per_type', limit.toString());
        const page = Math.floor(offset / limit) + 1;
        gammaUrl.searchParams.set('page', page.toString());
        gammaUrl.searchParams.set('type', 'events');
        const response = await fetch(gammaUrl.toString(), {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });
        if (!response.ok) throw new Error(`Search API responded with ${response.status}`);
        const rawData = await response.json();
        const eventsArray = Array.isArray(rawData) ? rawData : (rawData.events || []);
        const transformed = eventsArray.map(transformEvent);
        return Response.json({
            data: transformed.slice(0, limit),
            meta: { total: transformed.length, hasMore: eventsArray.length >= limit, page, limit },
            sidebar: { timeFilters: [], topicFilters: [], totalCount: 0 }
        });
    } catch (error) {
        return new Response(JSON.stringify({
            error: "Failed to search",
            data: [],
            meta: { total: 0, hasMore: false, page: 1, limit },
            sidebar: { timeFilters: [], topicFilters: [], totalCount: 0 }
        }), { status: 500 });
    }
}
