import type { LoaderFunctionArgs } from "react-router";

// Simple in-memory cache to prevent repeatedly hitting Gamma API with 500 limit
let cachedCategories: any[] | null = null;
let lastCacheTime = 0;
const CACHE_DURATION = 1000 * 60 * 30; // 30 minutes

export async function loader({ request }: LoaderFunctionArgs) {
    if (cachedCategories && Date.now() - lastCacheTime < CACHE_DURATION) {
        return Response.json(cachedCategories);
    }

    try {
        // Fetch a large number of recent active events to dynamically compute trending tags
        const res = await fetch('https://gamma-api.polymarket.com/events?closed=false&limit=500', {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'PolymarketWeb/1.0'
            }
        });

        if (!res.ok) {
            throw new Error(`Failed to fetch events for categories: ${res.status}`);
        }

        const events = await res.json();
        const tagStats: Record<string, { label: string; slug: string; volume: number }> = {};

        for (const event of events) {
            if (event.tags && Array.isArray(event.tags)) {
                const eventVol = Number(event.volume) || 0;
                for (const tag of event.tags) {
                    const labelLower = tag.label.toLowerCase();
                    if (!tagStats[labelLower]) {
                        tagStats[labelLower] = {
                            label: tag.label,
                            slug: tag.slug,
                            volume: 0
                        };
                    }
                    tagStats[labelLower].volume += eventVol;
                }
            }
        }

        // Exclude completely generic tags that don't make good navbar categories
        delete tagStats['all'];
        delete tagStats['trending'];
        delete tagStats['breaking'];
        delete tagStats['new'];

        // Sort dynamic tags by their total liquidity/volume across the 500 most active markets
        const dynamicTags = Object.values(tagStats)
            .sort((a, b) => b.volume - a.volume)
            .slice(0, 100); // Grab top 30 to give plenty of dynamic overflow

        // De-duplicate any tags that might collide with our exact forced top ones
        const forcedSlugs = ['politics', 'sports', 'crypto', 'iran', 'finance', 'geopolitics', 'tech', 'culture', 'economy', 'climate-science', 'mentions', 'elections'];

        const filteredDynamic = dynamicTags.filter(t => !forcedSlugs.includes(t.slug.toLowerCase()));

        // Our list consists of the core special items, followed by the most common polymarket tags (dynamically checked), and then the rest of the overflowing dynamic tags
        const categories = [
            { label: 'Trending', slug: '' },
            { label: 'Breaking', slug: 'breaking' },
            { label: 'New', slug: 'new' },
            // Add top 12 known categories if they were found in dynamic aggregation (almost certainly they were, but this guarantees consistent top-level ordering like PM website)
            ...forcedSlugs.map(slug => {
                const found = dynamicTags.find(t => t.slug.toLowerCase() === slug);
                if (found) return found;
                // fallback label capitalization
                return { label: slug.charAt(0).toUpperCase() + slug.slice(1).replace('-', ' '), slug };
            }),
            ...filteredDynamic
        ];

        cachedCategories = categories;
        lastCacheTime = Date.now();

        return Response.json(categories);
    } catch (err) {
        console.error('Error fetching dynamic categories:', err);
        // Fallback to static if request fails
        return Response.json([
            { label: 'Trending', slug: '' },
            { label: 'Politics', slug: 'politics' },
            { label: 'Crypto', slug: 'crypto' },
            { label: 'Sports', slug: 'sports' }
        ]);
    }
}
