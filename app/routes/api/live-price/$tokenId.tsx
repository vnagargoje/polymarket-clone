import type { LoaderFunctionArgs } from "react-router";

const CLOB_API_URL = 'https://clob.polymarket.com';

export async function loader({ params }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: "Token ID is required" }, { status: 400 });
    }

    const tokenIds = tokenId.split(',');
    const results: Record<string, number | null> = {};

    const fetchPriceForToken = async (id: string) => {
        let price: number | null = null;
        const maxRetries = 2;
        let attempt = 0;

        const headers = {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
            'Origin': 'https://polymarket.com',
            'Referer': 'https://polymarket.com/',
        };

        while (attempt < maxRetries && price === null) {
            try {
                // 1. Try Midpoint (Stable for categorical and binary)
                const midRes = await fetch(`${CLOB_API_URL}/midpoint?token_id=${id}`, { headers });
                if (midRes.ok) {
                    const data = await midRes.json();
                    if (data.mid) price = Number(data.mid);
                }

                // 2. Try Last Trade Price if midpoint failed
                if (price === null || price === 0) {
                    const lastRes = await fetch(`${CLOB_API_URL}/last-trade-price?token_id=${id}`, { headers });
                    if (lastRes.ok) {
                        const data = await lastRes.json();
                        if (data.price) price = Number(data.price);
                    }
                }

                // 3. Try Book if still failed
                if (price === null || price === 0) {
                    const bookRes = await fetch(`${CLOB_API_URL}/book?token_id=${id}`, { headers });
                    if (bookRes.ok) {
                        const data = await bookRes.json();
                        if (data.asks?.[0]?.price) {
                            price = Number(data.asks[0].price);
                        } else if (data.bids?.[0]?.price) {
                            price = Number(data.bids[0].price);
                        }
                    }
                }
            } catch (e) {
                attempt++;
                if (attempt < maxRetries) await new Promise(r => setTimeout(r, 500));
            }
        }
        return price;
    };

    // Fetch all in parallel
    await Promise.all(tokenIds.map(async (id) => {
        results[id] = await fetchPriceForToken(id);
    }));

    return Response.json(results);
}
