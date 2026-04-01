import type { LoaderFunctionArgs } from "react-router";

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const query = url.searchParams.get('q') || '';
    
    if (!query.trim()) {
        return Response.json({ events: [], profiles: [] });
    }

    const gammaSearchUrl = `https://gamma-api.polymarket.com/search-v2?q=${encodeURIComponent(query)}&optimized=true&limit_per_type=10&type=events&search_tags=true&search_profiles=true&cache=true`;

    try {
        const response = await fetch(gammaSearchUrl, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'PolymarketWeb/1.0'
            }
        });

        if (!response.ok) {
            throw new Error(`Gamma API responded with ${response.status}`);
        }

        const data = await response.json();
        
        // Normalize results
        return Response.json({
            events: data.events || [],
            profiles: data.profiles || []
        });

    } catch (error) {
        console.error('Error fetching from Gamma Search API:', error);
        return new Response(JSON.stringify({ 
            error: "Failed to fetch search results",
            events: [],
            profiles: []
        }), { 
            status: 500,
            headers: { "Content-Type": "application/json" }
        });
    }
}
