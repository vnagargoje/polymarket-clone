import type { LoaderFunctionArgs } from "react-router";

/**
 * Server-side proxy for Binance public API.
 *
 * The browser forwards any GET to /api/binance/<path>?<query> here; we call
 * https://api.binance.com/api/v3/<path>?<query> and return the response.
 *
 * Avoids potential CORS/geo-block issues from the browser calling Binance
 * directly and keeps all external traffic going through our server.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
    const splat = params["*"] ?? "";
    if (!splat) {
        return Response.json({ error: "path required" }, { status: 400 });
    }

    const upstreamQuery = new URL(request.url).searchParams.toString();
    const upstreamUrl = `https://api.binance.com/api/v3/${splat}${
        upstreamQuery ? `?${upstreamQuery}` : ""
    }`;

    try {
        const res = await fetch(upstreamUrl, {
            headers: { Accept: "application/json" },
        });
        const body = await res.text();
        return new Response(body, {
            status: res.status,
            headers: {
                "Content-Type":
                    res.headers.get("Content-Type") ?? "application/json",
                "Cache-Control": "public, max-age=5",
            },
        });
    } catch (err) {
        return Response.json(
            { error: "Binance proxy failed", detail: String(err) },
            { status: 502 },
        );
    }
}
