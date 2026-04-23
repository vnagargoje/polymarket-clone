import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { POLYMARKET_ENDPOINTS, isNetworkResolutionError } from "../_shared/polymarket-endpoints";
import { polymarketFetch } from "../_shared/polymarket-fetch";

/**
 * Generic server-side proxy for Polymarket data-api endpoints.
 *
 * Browser: fetch('/api/data/<path>?<query>')
 * Server:  forwards to https://data-api.polymarket.com/<path>?<query>
 *
 * data-api.polymarket.com does not emit permissive CORS headers, so every
 * browser-origin call must be proxied. Used for positions, closed-positions,
 * public-profile, value, etc. User's own trades go through /api/trades which
 * provides extra normalization.
 */
const DATA_API_URL = POLYMARKET_ENDPOINTS.dataApiBase;

const FORWARDED_HEADER_NAMES = new Set(["content-type", "accept"]);

function pickHeaders(source: Headers): Record<string, string> {
    const out: Record<string, string> = {};
    source.forEach((value, key) => {
        if (FORWARDED_HEADER_NAMES.has(key.toLowerCase())) out[key] = value;
    });
    if (!out["Accept"] && !out["accept"]) out["Accept"] = "application/json";
    out["User-Agent"] = "PolymarketWeb/1.0";
    return out;
}

async function proxy(request: Request, splat: string) {
    if (!splat) {
        return Response.json({ error: "path required" }, { status: 400 });
    }

    const upstreamQuery = new URL(request.url).searchParams.toString();
    const upstreamUrl = `${DATA_API_URL}/${splat}${upstreamQuery ? `?${upstreamQuery}` : ""}`;

    const init: RequestInit = {
        method: request.method,
        headers: pickHeaders(request.headers),
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
        const bodyText = await request.text();
        if (bodyText.length > 0) init.body = bodyText;
    }

    try {
        const res = await polymarketFetch(upstreamUrl, init);
        const body = await res.text();
        // 404 on /public-profile is normal for wallets without a profile; don't spam logs.
        const isExpected404 = res.status === 404 && /public-profile/.test(splat);
        if (process.env.NODE_ENV !== "production" && !res.ok && !isExpected404) {
            console.warn(`[api/data] ${res.status} ${upstreamUrl}`);
        }
        return new Response(body, {
            status: res.status,
            headers: {
                "Content-Type": res.headers.get("Content-Type") ?? "application/json",
                "Cache-Control": request.method === "GET" ? "private, max-age=5" : "no-store",
            },
        });
    } catch (err) {
        const isResolution = isNetworkResolutionError(err);
        if (!isResolution || process.env.NODE_ENV !== "production") {
            console.error(`[api/data] proxy error → ${upstreamUrl}:`, err);
        }
        return Response.json(
            { error: "data-api proxy failed", upstream: upstreamUrl, detail: String(err) },
            { status: 502 },
        );
    }
}

export async function loader({ request, params }: LoaderFunctionArgs) {
    return proxy(request, params["*"] ?? "");
}

export async function action({ request, params }: ActionFunctionArgs) {
    return proxy(request, params["*"] ?? "");
}
