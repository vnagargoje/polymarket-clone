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
        const tagStats: Record<string, { label: string; slug: string; volume: number; image?: string }> = {};

        for (const event of events) {
            if (event.tags && Array.isArray(event.tags)) {
                const eventVol = Number(event.volume) || 0;
                for (const tag of event.tags) {
                    const labelLower = tag.label.toLowerCase();
                    if (!tagStats[labelLower]) {
                        tagStats[labelLower] = {
                            label: tag.label,
                            slug: tag.slug,
                            volume: 0,
                            image: tag.image || tag.icon
                        };
                    }
                    tagStats[labelLower].volume += eventVol;
                    // Keep the best image if multiple exist for the same tag label
                    if (!tagStats[labelLower].image && (tag.image || tag.icon)) {
                        tagStats[labelLower].image = tag.image || tag.icon;
                    }
                }
            }
        }

        // Exclude generic tags
        const EXCLUDED_TAGS = ['all', 'trending', 'breaking', 'new', 'active', 'closed'];
        EXCLUDED_TAGS.forEach(tag => delete tagStats[tag]);

        // Prioritize these slugs in the final list if they exist in the data
        const PRIORITY_SLUGS = ['politics', 'sports', 'crypto', 'finance', 'tech', 'pop-culture', 'business', 'science', 'gaming'];

        const allTags = Object.values(tagStats).sort((a, b) => b.volume - a.volume);

        const prioritized = allTags.filter((t: any) => PRIORITY_SLUGS.includes(t.slug.toLowerCase()));
        const others = allTags.filter((t: any) => !PRIORITY_SLUGS.includes(t.slug.toLowerCase()));

        const categories = [
            { label: 'Trending', slug: '' },
            ...prioritized,
            ...others
        ].slice(0, 100); // Keep top 50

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
