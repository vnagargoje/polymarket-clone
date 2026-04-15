import type { LoaderFunctionArgs } from "react-router";

const GAMMA_API = 'https://gamma-api.polymarket.com';
const HEADERS = { 'Accept': 'application/json' };

export async function loader({ params, request }: LoaderFunctionArgs) {
    const marketId = params.id!;
    const url = new URL(request.url);
    const eventId = url.searchParams.get('eventId');

    try {
        let targetEventId = eventId;

        // 1. If no eventId, look up the market to find its eventId
        if (!targetEventId || targetEventId === 'undefined' || targetEventId === 'null') {
            const marketSearch = await fetch(`${GAMMA_API}/markets?slug=${marketId}`, { headers: HEADERS });
            if (marketSearch.ok) {
                const markets = await marketSearch.json();
                if (markets && markets.length > 0) {
                    targetEventId = markets[0].eventId;
                }
            }
        }

        let marketsToMap: any[] = [];

        if (targetEventId && targetEventId !== 'undefined' && targetEventId !== 'null') {
            // 2. Fetch Event data
            const res = await fetch(`${GAMMA_API}/events/${targetEventId}`, { headers: HEADERS });
            if (res.ok) {
                const eventData = await res.json();
                if (eventData && eventData.markets) {
                    marketsToMap = eventData.markets;
                }
            }
        }

        // 3. Fallback: If no related markets, fetch trending markets
        if (marketsToMap.length === 0) {
            const trendingRes = await fetch(`${GAMMA_API}/markets?limit=10&active=true&closed=false&sortBy=volume24h&sortDirection=desc`, { headers: HEADERS });
            if (trendingRes.ok) {
                marketsToMap = await trendingRes.json();
            }
        }

        // 4. Map markets
        const related = marketsToMap
            .filter((m: any) => 
                m.id !== marketId && 
                m.slug !== marketId && 
                m.active && 
                !m.closed
            )
            .map((m: any) => {
                let price = 0;
                try {
                    const outcomePrices = typeof m.outcomePrices === 'string' 
                        ? JSON.parse(m.outcomePrices) 
                        : m.outcomePrices;
                    price = outcomePrices && outcomePrices.length > 0 ? parseFloat(outcomePrices[0]) : 0;
                } catch (e) {
                    price = 0;
                }

                return {
                    id: m.id,
                    slug: m.slug,
                    question: m.question,
                    price: price,
                    volume: parseFloat(m.volume || 0),
                    image: m.icon || m.image,
                    groupItemTitle: m.groupItemTitle || (m.outcomes ? (typeof m.outcomes === 'string' ? JSON.parse(m.outcomes)[0] : m.outcomes[0]) : ''),
                };
            })
            .filter((m: any) => m.price > 0.01) // Don't show 1% or 0% markets
            .sort((a: any, b: any) => b.volume - a.volume)
            .slice(0, 4);

        return Response.json(related);
    } catch (e) {
        console.error('[related-markets] proxy error:', e);
        return Response.json([]);
    }
}
