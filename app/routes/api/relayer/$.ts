import 'dotenv/config';
import crypto from 'node:crypto';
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
    // Dynamic lookup so Vite doesn't statically analyse away unknown keys.
    const metaEnv = import.meta.env as Record<string, string | undefined>;
    return metaEnv[name] ?? metaEnv[`VITE_${name}`];
}

function readEnv(name: string): string {
    const raw =
        process.env[name] ??
        process.env[`VITE_${name}`] ??
        readMetaEnv(name) ??
        FILE_ENV[name] ??
        FILE_ENV[`VITE_${name}`];
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/^['\"]|['\"]$/g, '');
}

const RELAYER_API_URL = readEnv('RELAYER_API_URL') || 'https://relayer-v2.polymarket.com';

/**
 * Build POLY_BUILDER_* HMAC auth headers required by relayer-v2.
 *
 * The signing message is: timestamp + METHOD + relayerPath + body
 * Mirrors @polymarket/builder-signing-sdk BuilderSigner.createBuilderHeaderPayload().
 *
 * Required env vars (VITE_ prefix also accepted):
 *   POLY_BUILDER_API_KEY  (falls back to RELAYER_API_KEY for backwards compat)
 *   POLY_BUILDER_SECRET   (base64-encoded HMAC secret)
 *   POLY_BUILDER_PASSPHRASE
 */
function buildBuilderAuth(
    method: string,
    relayerPath: string,
    body: string,
): Record<string, string> {
    const key = readEnv('POLY_BUILDER_API_KEY') || readEnv('RELAYER_API_KEY');
    const secret = readEnv('POLY_BUILDER_SECRET');
    const passphrase = readEnv('POLY_BUILDER_PASSPHRASE');

    if (!key || !secret || !passphrase) {
        throw new Error(
            'Missing relayer builder credentials. Add POLY_BUILDER_API_KEY (or RELAYER_API_KEY), ' +
            'POLY_BUILDER_SECRET, and POLY_BUILDER_PASSPHRASE to your .env file.',
        );
    }

    const ts = Math.floor(Date.now() / 1000);
    const message = `${ts}${method}${relayerPath}${body}`;
    const rawSig = crypto
        .createHmac('sha256', Buffer.from(secret, 'base64'))
        .update(message)
        .digest('base64');
    // URL-safe base64: + → -, / → _
    const sig = rawSig.replace(/\+/g, '-').replace(/\//g, '_');

    return {
        POLY_BUILDER_API_KEY: key,
        POLY_BUILDER_PASSPHRASE: passphrase,
        POLY_BUILDER_SIGNATURE: sig,
        POLY_BUILDER_TIMESTAMP: String(ts),
    };
}

function baseHeaders(request: Request): Record<string, string> {
    const out: Record<string, string> = { Accept: 'application/json' };
    const contentType = request.headers.get('content-type');
    if (contentType) out['Content-Type'] = contentType;
    return out;
}

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorDetail(err: unknown): string {
    const parts: string[] = [];
    let current: any = err;

    for (let depth = 0; current && depth < 4; depth += 1) {
        const name = current?.name ? `${current.name}: ` : '';
        const code = current?.code ? ` (${current.code})` : '';
        const message = current?.message ? `${name}${current.message}${code}` : String(current);
        if (message && !parts.includes(message)) parts.push(message);
        current = current?.cause;
    }

    return parts.join(' | ') || String(err);
}

function isDnsResolutionError(err: unknown): boolean {
    const detail = errorDetail(err);
    return /ENOTFOUND|EAI_AGAIN|ERR_INVALID_IP_ADDRESS/i.test(detail);
}

function isRetryableNetworkError(err: unknown): boolean {
    const detail = errorDetail(err);
    return /ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|ERR_INVALID_IP_ADDRESS|fetch failed/i.test(detail);
}

async function fetchRelayerWithRetry(upstreamUrl: string, init: RequestInit, method: string) {
    const maxAttempts = method === 'GET' || method === 'HEAD' ? 3 : 2;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            return await polymarketFetch(upstreamUrl, init);
        } catch (err) {
            lastErr = err;
            const canRetry =
                attempt < maxAttempts &&
                (
                    ((method === 'GET' || method === 'HEAD') && isRetryableNetworkError(err)) ||
                    // POST /submit carries signed, nonce-sensitive payloads. Only retry if the
                    // failure happened before any connection could be made (DNS/setup), avoiding
                    // accidental duplicate submissions when the relayer received the first request.
                    (!(method === 'GET' || method === 'HEAD') && isDnsResolutionError(err))
                );

            if (!canRetry) break;
            await sleep(250 * attempt);
        }
    }

    throw lastErr;
}

async function proxy(request: Request, splat: string) {
    if (!splat) {
        return Response.json({ error: 'path required' }, { status: 400 });
    }

    // Read body first so we can include it in the HMAC signature.
    let bodyText = '';
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        bodyText = await request.text();
    }

    // The relayer path used in the HMAC message matches what the upstream sees: /submit, /nonce, etc.
    const relayerPath = `/${splat}`;

    let headers: Record<string, string>;
    try {
        headers = {
            ...baseHeaders(request),
            ...buildBuilderAuth(request.method, relayerPath, bodyText),
        };
    } catch (err) {
        return Response.json(
            { error: 'Relayer auth is not configured', detail: String(err) },
            { status: 500 },
        );
    }

    const upstreamQuery = new URL(request.url).searchParams.toString();
    const upstreamUrl = `${RELAYER_API_URL}${relayerPath}${upstreamQuery ? `?${upstreamQuery}` : ''}`;

    const init: RequestInit = { method: request.method, headers };
    if (bodyText.length > 0) init.body = bodyText;

    try {
        const upstream = await fetchRelayerWithRetry(upstreamUrl, init, request.method);
        const raw = await upstream.text();

        return new Response(raw, {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        return Response.json(
            {
                error: 'Relayer proxy failed',
                detail: errorDetail(err),
                upstream: `${RELAYER_API_URL}${relayerPath}`,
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
