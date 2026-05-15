import type { LoaderFunctionArgs } from "react-router";
import { polymarketFetch } from "../_shared/polymarket-fetch";

/**
 * Proxy for Polymarket's crypto price-history API (Chainlink oracle data).
 * Returns: [{ timestamp: number, value: number }, ...]
 *
 * Query params:
 *   symbol         — e.g. "BTC", "ETH", "SOL"
 *   eventStartTime — ISO UTC window start, e.g. "2026-04-17T13:15:00Z"
 *   eventEndTime   — ISO UTC window end   (optional)
 */
export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const symbol = url.searchParams.get("symbol");
    const eventStartTime = url.searchParams.get("eventStartTime");
    const eventEndTime = url.searchParams.get("eventEndTime");

    if (!symbol || !eventStartTime) {
        return Response.json(
            { error: "symbol and eventStartTime are required" },
            { status: 400 },
        );
    }

    try {
        const apiUrl = new URL("https://polymarket.com/api/crypto/price-history");
        apiUrl.searchParams.set("symbol", symbol);
        apiUrl.searchParams.set("eventStartTime", eventStartTime);
        if (eventEndTime) apiUrl.searchParams.set("eventEndTime", eventEndTime);

        const fetchHeaders = {
            Accept: "application/json",
            "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
        };

        const fetchWithRetry = async (url: string) => {
            for (let i = 0; i < 3; i++) {
                try {
                    const res = await polymarketFetch(url, { headers: fetchHeaders, signal: AbortSignal.timeout(10_000) });
                    if (res.ok) return res;
                } catch (e) {
                    if (i === 2) throw e;
                    await new Promise(r => setTimeout(r, 500 * (i + 1)));
                }
            }
            return null;
        };

        const response = await fetchWithRetry(apiUrl.toString());

        if (!response) {
            return Response.json(
                { error: "Polymarket API error: fetch failed after retries" },
                { status: 502 },
            );
        }

        if (!response.ok) {
            return Response.json(
                { error: `Polymarket API error: ${response.status}` },
                { status: response.status },
            );
        }

        const data = await response.json();
        return Response.json(data, {
            headers: { "Cache-Control": "no-cache, no-store" },
        });
    } catch (err: any) {
        console.error("[crypto/history] Error:", err.message);
        return Response.json({ error: "Failed to fetch history" }, { status: 502 });
    }
}
