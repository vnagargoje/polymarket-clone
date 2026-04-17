import type { LoaderFunctionArgs } from "react-router";
import { fetchWithRetry } from "~/utils/fetch-utils";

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



    try {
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
        apiUrl.searchParams.set('interval', interval);
        apiUrl.searchParams.set('fidelity', fidelityValue.toString());

        const response = await fetchWithRetry(apiUrl.toString(), {
            headers: {
                'Accept': 'application/json, text/plain, */*',
                'Origin': 'https://polymarket.com',
                'Referer': 'https://polymarket.com/',
                'Accept-Language': 'en-US,en;q=0.9',
            }
        });

        if (!response.ok) {
            if (response.status === 403) {
                if (!hasLoggedForbidden) {
                    console.warn(`[price-history] Forbidden (403). Some charts will be empty because Polymarket is restricted in your current region (e.g. US). Silencing further warnings.`);
                    hasLoggedForbidden = true;
                }
                return Response.json({ error: "Forbidden (Geo-blocked)" }, { status: 403 });
            }
            if (response.status === 404) {
                return Response.json({ history: [] }, { status: 200 });
            }
            throw new Error(`CLOB API error: ${response.status}`);
        }

        const data = await response.json();
        return Response.json(data);

    } catch (error: any) {
        console.error(`[price-history] Final failure for ${tokenId}:`, error.message || error);
        return Response.json(
            {
                error: "Failed to fetch price history",
                details: error instanceof Error ? error.message : String(error)
            },
            { status: 500 }
        );
    }

    return Response.json({ error: "Failed after retries" }, { status: 500 });
}
