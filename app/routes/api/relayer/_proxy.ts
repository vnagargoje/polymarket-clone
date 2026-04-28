import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

const RELAYER_BACKEND_URL = process.env.RELAYER_BACKEND_URL || 'http://localhost:8787';

function pickHeaders(source: Headers): Record<string, string> {
    const out: Record<string, string> = {};
    source.forEach((value, key) => {
        const k = key.toLowerCase();
        if (k === 'content-type' || k === 'accept' || k === 'x-idempotency-key') {
            out[key] = value;
        }
    });
    if (!out['Accept'] && !out['accept']) out['Accept'] = 'application/json';
    return out;
}

export async function proxyRelayerRequest(request: Request, path: string) {
    const url = `${RELAYER_BACKEND_URL}${path}`;
    const init: RequestInit = {
        method: request.method,
        headers: pickHeaders(request.headers),
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
        const text = await request.text();
        if (text.length > 0) init.body = text;
    }

    try {
        const upstream = await fetch(url, init);
        const body = await upstream.text();
        return new Response(body, {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        return Response.json(
            {
                success: false,
                error: 'Relayer backend unreachable',
                detail: String(err),
                backendUrl: RELAYER_BACKEND_URL,
            },
            { status: 502 },
        );
    }
}

export async function proxyRelayerAction({ request }: ActionFunctionArgs, path: string) {
    return proxyRelayerRequest(request, path);
}

export async function proxyRelayerLoader({ request }: LoaderFunctionArgs, path: string) {
    return proxyRelayerRequest(request, path);
}
