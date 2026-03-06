import type { LoaderFunctionArgs } from "react-router";

export async function loader({ params }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: 'tokenId is required' }, { status: 400 });
    }

    try {
        const res = await fetch(`https://clob.polymarket.com/book?token_id=${tokenId}`, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'PolymarketWeb/1.0',
            },
            signal: AbortSignal.timeout(6000),
        });

        if (!res.ok) {
            throw new Error(`CLOB API error: ${res.status}`);
        }

        const book = await res.json();

        // book shape: { market: string, asset_id: string, bids: [{price, size}], asks: [{price, size}], hash: string }
        return Response.json(book, {
            headers: {
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        console.error(`[orderbook] Error fetching order book for token ${tokenId}:`, err);
        return Response.json({ bids: [], asks: [] }, { status: 200 });
    }
}
