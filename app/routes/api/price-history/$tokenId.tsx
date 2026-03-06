import type { LoaderFunctionArgs } from "react-router";

// Map our UI intervals to what the CLOB API expects
const INTERVAL_MAP: Record<string, string> = {
    '1h': '1h',
    '6h': '6h',
    '1d': '1d',
    '1w': '1w',
    '1m': '1m',
    'all': 'max',
};

export async function loader({ params, request }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: "Token ID is required" }, { status: 400 });
    }

    const url = new URL(request.url);
    const rawInterval = url.searchParams.get('interval') || '1m';
    const interval = INTERVAL_MAP[rawInterval] ?? '1m';



    try {
        // Fidelity = minute-resolution of each data point.
        // Coarser fidelity (bigger number) for longer intervals prevents API from
        // truncating the response — 'max' MUST use daily (1440) to get Aug→now data.
        const FIDELITY_MAP: Record<string, number> = {
            '1h': 1,
            '6h': 5,
            '1d': 15,
            '1w': 60,
            '1m': 240,
            'max': 1440,   // daily → full market history since creation
        };
        const fidelity = FIDELITY_MAP[interval] ?? 1440;

        const apiUrl = `https://clob.polymarket.com/prices-history?interval=${interval}&market=${tokenId}&fidelity=${fidelity}`;
        const response = await fetch(apiUrl, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'Mozilla/5.0 (compatible; PolymarketWeb/1.0)',
            }
        });

        if (!response.ok) {
            throw new Error(`CLOB API error: ${response.status}`);
        }

        const data = await response.json();
        return Response.json(data);
    } catch (error) {
        console.error("Error fetching price history:", error);
        return Response.json(
            { error: "Failed to fetch price history" },
            { status: 500 }
        );
    }
}
