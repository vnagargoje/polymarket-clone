import type { LoaderFunctionArgs } from "react-router";

const CLOB_API_URL = 'https://clob.polymarket.com';

export async function loader({ params }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: "Token ID is required" }, { status: 400 });
    }

    let price = 0;

    try {
        // 1. Try Midpoint
        try {
            const response = await fetch(
                `${CLOB_API_URL}/midpoint?token_id=${tokenId}`,
                {
                    headers: {
                        'Accept': 'application/json',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                    }
                }
            );
            if (response.ok) {
                const data = await response.json();
                price = Number(data.mid || 0);
            }
        } catch (e) {
            console.warn(`Midpoint fetch failed for ${tokenId}`);
        }

        // 2. Fallback: If midpoint is 0 (or failed), fetch Last Trade Price
        if (price === 0) {
            try {
                const lastTradeResponse = await fetch(
                    `${CLOB_API_URL}/last-trade-price?token_id=${tokenId}`,
                    { headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' } }
                );
                if (lastTradeResponse.ok) {
                    const lastTradeData = await lastTradeResponse.json();
                    if (lastTradeData.price) {
                        price = Number(lastTradeData.price);
                    }
                }
            } catch (e) { }
        }

        // 3. Double Fallback: If still 0, fetch Orderbook Best Ask
        if (price === 0) {
            try {
                const bookResponse = await fetch(
                    `${CLOB_API_URL}/book?token_id=${tokenId}`,
                    { headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' } }
                );
                if (bookResponse.ok) {
                    const bookData = await bookResponse.json();
                    // Use best ask if available (lowest sell price)
                    if (bookData.asks && bookData.asks.length > 0) {
                        price = Number(bookData.asks[0].price);
                    }
                }
            } catch (e) { }
        }

        return Response.json({
            // If price is still 0, return null to use Gamma fallback
            price: price > 0 ? price : null,
            timestamp: Date.now()
        });

    } catch (error) {
        console.error("Error fetching live price:", error);
        // Return null instead of 500 to fallback gracefully
        return Response.json({ price: null, timestamp: Date.now() });
    }
}
