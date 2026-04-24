import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

/**
 * Generic server-side proxy for Polymarket CLOB endpoints.
 *
 * Browser: fetch('/api/clob/<path>?<query>', { method, headers, body })
 * Server:  forwards to https://clob.polymarket.com/<path>?<query>
 *
 * Polymarket's CLOB does not emit `Access-Control-Allow-Origin`, so every
 * CLOB call from a browser origin must go through this proxy. We forward any
 * POLY_* auth headers (L1 for /auth/api-key, L2 for authenticated reads, etc.)
 * along with Content-Type/Accept.
 */
const CLOB_API_URL = "https://clob.polymarket.com";

const FORWARDED_HEADER_NAMES = new Set(["content-type", "accept"]);

function pickHeaders(source: Headers): Record<string, string> {
    const out: Record<string, string> = {};
    source.forEach((value, key) => {
        const k = key.toLowerCase();
        if (FORWARDED_HEADER_NAMES.has(k)) {
            out[key] = value;
            return;
        }
        if (k.startsWith("poly_") || k.startsWith("poly-")) {
            // Upstream expects POLY_* in UPPERCASE with underscores.
            const outKey = k.toUpperCase().replace(/-/g, "_");
            out[outKey] = value;
        }
    });
    if (!out["Accept"] && !out["accept"]) out["Accept"] = "application/json";
    return out;
}

async function proxy(request: Request, splat: string) {
    if (!splat) {
        return Response.json({ error: "path required" }, { status: 400 });
    }

    const upstreamQuery = new URL(request.url).searchParams.toString();
    const upstreamUrl = `${CLOB_API_URL}/${splat}${
        upstreamQuery ? `?${upstreamQuery}` : ""
    }`;

    const init: RequestInit = {
        method: request.method,
        headers: pickHeaders(request.headers),
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
        const bodyText = await request.text();
        if (bodyText.length > 0) init.body = bodyText;
    }

    try {
        const res = await fetch(upstreamUrl, init);
        const body = await res.text();
        return new Response(body, {
            status: res.status,
            headers: {
                "Content-Type":
                    res.headers.get("Content-Type") ?? "application/json",
                "Cache-Control":
                    request.method === "GET" ? "public, max-age=2" : "no-store",
            },
        });
    } catch (err) {
        return Response.json(
            { error: "CLOB proxy failed", detail: String(err) },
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
