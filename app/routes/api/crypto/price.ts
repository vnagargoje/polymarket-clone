import type { LoaderFunctionArgs } from "react-router";
import { polymarketFetch } from "../_shared/polymarket-fetch";

/**
 * Proxy for Polymarket's crypto-price API (Chainlink oracle data).
 * Returns: { openPrice, closePrice, timestamp, completed }
 *
 * When `variant` is provided (e.g. "fiveminute"), the upstream API returns
 * the correct openPrice but null closePrice for live slots.  We therefore
 * fire two parallel upstream calls and merge: openPrice from the variant
 * call, closePrice from the plain call.
 *
 * Query params:
 *   symbol         — e.g. "BTC", "ETH", "SOL"
 *   eventStartTime — ISO UTC string, e.g. "2026-04-17T13:15:00Z"
 *   variant        — optional, e.g. "fiveminute", "fifteenminute"
 */
export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const symbol = url.searchParams.get("symbol");
    const eventStartTime = url.searchParams.get("eventStartTime");
    const variant = url.searchParams.get("variant");

    if (!symbol || !eventStartTime) {
        return Response.json(
            { error: "symbol and eventStartTime are required" },
            { status: 400 },
        );
    }

    const fetchHeaders = {
        Accept: "application/json",
        "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    };

    try {
        // Plain call (returns closePrice for live slots)
        const plainUrl = new URL("https://polymarket.com/api/crypto/crypto-price");
        plainUrl.searchParams.set("symbol", symbol);
        plainUrl.searchParams.set("eventStartTime", eventStartTime);

        if (!variant) {
            // No variant — single call
            const response = await polymarketFetch(plainUrl.toString(), {
                headers: fetchHeaders,
                signal: AbortSignal.timeout(10_000),
            });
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
        }

        // With variant — two parallel calls, merge openPrice + closePrice
        const variantUrl = new URL("https://polymarket.com/api/crypto/crypto-price");
        variantUrl.searchParams.set("symbol", symbol);
        variantUrl.searchParams.set("eventStartTime", eventStartTime);
        variantUrl.searchParams.set("variant", variant);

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

        const [plainRes, variantRes] = await Promise.all([
            fetchWithRetry(plainUrl.toString()),
            fetchWithRetry(variantUrl.toString()),
        ]);

        const plainData = plainRes ? await plainRes.json() : {};
        const variantData = variantRes ? await variantRes.json() : {};

        // Merge: openPrice from variant (correct Chainlink window price),
        //        closePrice from plain (live current price)
        // CRITICAL: If variant is requested, we MUST NOT fall back to plainData.openPrice (which is 24h open).
        const merged = {
            openPrice: variant ? variantData.openPrice : (variantData.openPrice ?? plainData.openPrice),
            closePrice: plainData.closePrice ?? variantData.closePrice,
            timestamp: plainData.timestamp ?? variantData.timestamp,
            completed: variantData.completed ?? plainData.completed ?? false,
        };

        return Response.json(merged, {
            headers: { "Cache-Control": "no-cache, no-store" },
        });
    } catch (err: any) {
        console.error("[crypto/price] Error:", err.message);
        return Response.json({ error: "Failed to fetch price" }, { status: 502 });
    }
}
