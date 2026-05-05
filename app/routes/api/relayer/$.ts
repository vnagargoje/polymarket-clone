import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { polymarketFetch } from '../_shared/polymarket-fetch';

const ENV_FILE_PATH = path.join(process.cwd(), '.env');
const FILE_ENV: Record<string, string> = (() => {
    try {
        if (!fs.existsSync(ENV_FILE_PATH)) return {};
        return dotenv.parse(fs.readFileSync(ENV_FILE_PATH, 'utf8'));
    } catch {
        return {};
    }
})();

function readMetaEnv(name: string): string | undefined {
    if (name === 'RELAYER_API_URL') return import.meta.env.RELAYER_API_URL;
    if (name === 'RELAYER_API_KEY') return import.meta.env.RELAYER_API_KEY;
    if (name === 'RELAYER_API_KEY_ADDRESS') return import.meta.env.RELAYER_API_KEY_ADDRESS;
    if (name === 'VITE_RELAYER_API_URL') return import.meta.env.VITE_RELAYER_API_URL;
    if (name === 'VITE_RELAYER_API_KEY') return import.meta.env.VITE_RELAYER_API_KEY;
    if (name === 'VITE_RELAYER_API_KEY_ADDRESS') return import.meta.env.VITE_RELAYER_API_KEY_ADDRESS;
    return undefined;
}

function readEnv(name: string): string {
    const raw =
        process.env[name] ??
        process.env[`VITE_${name}`] ??
        readMetaEnv(name) ??
        readMetaEnv(`VITE_${name}`) ??
        FILE_ENV[name] ??
        FILE_ENV[`VITE_${name}`];
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/^['\"]|['\"]$/g, '');
}

const RELAYER_API_URL = readEnv('RELAYER_API_URL') || 'https://relayer-v2.polymarket.com';

function relayerAuthHeaders(): Record<string, string> {
    const apiKey = readEnv('RELAYER_API_KEY');
    const apiKeyAddress = readEnv('RELAYER_API_KEY_ADDRESS');

    if (!apiKey || !apiKeyAddress) {
        throw new Error('Missing RELAYER_API_KEY or RELAYER_API_KEY_ADDRESS');
    }

    return {
        RELAYER_API_KEY: apiKey,
        RELAYER_API_KEY_ADDRESS: apiKeyAddress,
    };
}

function pickHeaders(request: Request): Record<string, string> {
    const out: Record<string, string> = {
        Accept: 'application/json',
        ...relayerAuthHeaders(),
    };

    const contentType = request.headers.get('content-type');
    if (contentType) {
        out['Content-Type'] = contentType;
    }

    return out;
}

async function proxy(request: Request, splat: string) {
    if (!splat) {
        return Response.json({ error: 'path required' }, { status: 400 });
    }

    let headers: Record<string, string>;
    try {
        headers = pickHeaders(request);
    } catch (err) {
        return Response.json(
            {
                error: 'Relayer auth is not configured',
                detail: String(err),
            },
            { status: 500 },
        );
    }

    const upstreamQuery = new URL(request.url).searchParams.toString();
    const upstreamUrl = `${RELAYER_API_URL}/${splat}${upstreamQuery ? `?${upstreamQuery}` : ''}`;

    const init: RequestInit = {
        method: request.method,
        headers,
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
        const bodyText = await request.text();
        if (bodyText.length > 0) init.body = bodyText;
    }

    try {
        const upstream = await polymarketFetch(upstreamUrl, init);
        const raw = await upstream.text();

        return new Response(raw, {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
                'Cache-Control': request.method === 'GET' ? 'no-store' : 'no-store',
            },
        });
    } catch (err) {
        return Response.json(
            {
                error: 'Relayer proxy failed',
                detail: String(err),
            },
            { status: 502 },
        );
    }
}

export async function loader({ request, params }: LoaderFunctionArgs) {
    return proxy(request, params['*'] ?? '');
}

export async function action({ request, params }: ActionFunctionArgs) {
    return proxy(request, params['*'] ?? '');
}
