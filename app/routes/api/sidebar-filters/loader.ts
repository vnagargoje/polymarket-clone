import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API_URL = 'https://gamma-api.polymarket.com/events';

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const category = url.searchParams.get('category');
    const search = url.searchParams.get('search');

    if (!category && !search) {
        return Response.json({ timeFilters: [], topicFilters: [], totalCount: 0 });
    }

    try {
        const gammaUrl = new URL(GAMMA_API_URL);
        gammaUrl.searchParams.set('closed', 'false');
        gammaUrl.searchParams.set('limit', '500'); // Fetch a large batch for discovery

        if (category) {
            gammaUrl.searchParams.set('tag_slug', category.toLowerCase());
        }

        const response = await fetch(gammaUrl.toString(), {
            headers: { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' }
        });

        if (!response.ok) throw new Error(`Gamma API responded with ${response.status}`);

        const events = await response.json();
        const timeFilters: Record<string, any> = {};
        const topicFilters: Record<string, any> = {};
        let totalCount = events.length;

        // Universal Time Pattern
        const TIME_KEYWORDS = [
            'daily', 'weekly', 'monthly', 'yearly', 'pre-market', 'etf',
            '5-min', '15-min', '1-hour', '4-hour', 'daily-close'
        ];

        events.forEach((event: any) => {
            if (!event || !event.tags) return;

            event.tags.forEach((tag: any) => {
                const slug = tag.slug?.toLowerCase();
                const label = tag.label;
                if (!slug || !label || slug === category?.toLowerCase()) return;

                const image = tag.image || tag.icon;
                const isTime = TIME_KEYWORDS.some(k => slug.includes(k) || label.toLowerCase().includes(k));

                if (isTime) {
                    if (!timeFilters[slug]) timeFilters[slug] = { label, slug, count: 0, image };
                    timeFilters[slug].count++;
                } else {
                    if (!topicFilters[slug]) topicFilters[slug] = { label, slug, count: 0, volume: 0, image };
                    topicFilters[slug].count++;
                    topicFilters[slug].volume += Number(event.volume) || 0;
                }
            });
        });

        const sortedTime = Object.values(timeFilters).sort((a, b) => b.count - a.count);
        const sortedTopics = Object.values(topicFilters)
            .sort((a, b) => b.count - a.count || b.volume - a.volume)
            .slice(0, 30); // Top 30 topics for icons

        return Response.json({
            timeFilters: sortedTime,
            topicFilters: sortedTopics,
            totalCount
        });

    } catch (error) {
        console.error('Error fetching universal filters:', error);
        return Response.json({ timeFilters: [], topicFilters: [], totalCount: 0, error: true });
    }
}
