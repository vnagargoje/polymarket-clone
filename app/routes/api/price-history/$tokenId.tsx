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

// Track if we've already warned about geo-blocking in this session to avoid terminal spam
let hasLoggedForbidden = false;

export async function loader({ params, request }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: "Token ID is required" }, { status: 400 });
    }

    const url = new URL(request.url);
    const rawInterval = url.searchParams.get('interval') || '1m';
    const interval = INTERVAL_MAP[rawInterval] ?? '1m';



    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout

            // Fidelity = minute-resolution of each data point.
            const FIDELITY_MAP: Record<string, number> = {
                '1h': 1,
                '6h': 5,
                '1d': 15,
                '1w': 60,
                '1m': 240,
                'max': 1440,
            };
            const fidelityValue = FIDELITY_MAP[interval] ?? 240;

            const apiUrl = new URL('https://clob.polymarket.com/prices-history');
            apiUrl.searchParams.set('market', tokenId);
            apiUrl.searchParams.set('interval', interval === 'all' ? 'max' : interval);
            apiUrl.searchParams.set('fidelity', fidelityValue.toString());

            const response = await fetch(apiUrl.toString(), {
                headers: {
                    'Accept': 'application/json, text/plain, */*',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
                    'Origin': 'https://polymarket.com',
                    'Referer': 'https://polymarket.com/',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errorText = await response.text();
                if (response.status === 403) {
                    if (!hasLoggedForbidden) {
                        console.warn(`[price-history] Forbidden (403). Some charts will be empty because Polymarket is restricted in your current region (e.g. US). Silencing further warnings.`);
                        hasLoggedForbidden = true;
                    }
                    return Response.json({ error: "Forbidden (Geo-blocked)" }, { status: 403 });
                }
                throw new Error(`CLOB API error: ${response.status}`);
            }

            const data = await response.json();
            return Response.json(data);

        } catch (error: any) {
            attempt++;
            const isTimeout = error.name === 'AbortError' || error.message?.includes('timeout');
            const isDNSError = error.code === 'ENOTFOUND' || error.message?.includes('getaddrinfo');

            console.error(`[price-history] Attempt ${attempt} failed for ${tokenId}:`, error.message || error);

            if (attempt >= maxRetries) {
                return Response.json(
                    {
                        error: isTimeout ? "Request timed out" : isDNSError ? "DNS lookup failed" : "Failed to fetch price history",
                        details: error instanceof Error ? error.message : String(error)
                    },
                    { status: 500 }
                );
            }
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
    }

    return Response.json({ error: "Failed after retries" }, { status: 500 });
}
