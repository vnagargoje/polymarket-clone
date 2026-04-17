import type { LoaderFunctionArgs } from "react-router";

export async function loader({ params }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: 'tokenId is required' }, { status: 400 });
    }

    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout

            const res = await fetch(`https://clob.polymarket.com/book?token_id=${tokenId}`, {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
                    'Origin': 'https://polymarket.com',
                    'Referer': 'https://polymarket.com/',
                },
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!res.ok) {
                if (res.status === 403) {
                    console.warn(`[orderbook] Forbidden (403) for token ${tokenId}. Possibly geo-blocked.`);
                    return Response.json({ bids: [], asks: [], error: "Forbidden (Geo-blocked)" }, { status: 200 });
                }
                if (res.status === 404) {
                    // Contract already resolved or never existed — no point retrying
                    return Response.json({ bids: [], asks: [], error: "Market resolved or not found" }, { status: 200 });
                }
                throw new Error(`CLOB API error: ${res.status}`);
            }

            const book = await res.json();
            return Response.json(book, {
                headers: { 'Cache-Control': 'no-store' },
            });

        } catch (err: any) {
            attempt++;
            const isTimeout = err.name === 'AbortError' || err.message?.includes('timeout');
            const isDNSError = err.code === 'ENOTFOUND' || err.message?.includes('getaddrinfo');

            console.error(`[orderbook] Attempt ${attempt} failed for ${tokenId}:`, err.message || err);

            if (attempt >= maxRetries) {
                return Response.json({
                    bids: [],
                    asks: [],
                    error: isTimeout ? "Request timed out" : isDNSError ? "DNS lookup failed (clob.polymarket.com)" : "Failed to fetch orderbook"
                }, { status: 200 });
            }

            // Short delay before retry
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
    }

    return Response.json({ bids: [], asks: [] }, { status: 200 });
}
