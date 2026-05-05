import type { LoaderFunctionArgs } from 'react-router';

const CLOB_HOST = process.env.CLOB_API_HOST || 'https://clob.polymarket.com';

function extractProxyAddress(data: any): string | null {
    const candidate =
        data?.proxyAddress ??
        data?.proxy_address ??
        data?.proxy ??
        data?.walletAddress ??
        data?.wallet_address ??
        data?.safeAddress ??
        data?.safe_address ??
        data?.safe ??
        null;

    if (typeof candidate !== 'string') return null;
    const cleaned = candidate.trim();
    return /^0x[0-9a-fA-F]{40}$/.test(cleaned) ? cleaned : null;
}

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const ownerAddress = url.searchParams.get('address');

    if (!ownerAddress) {
        return Response.json({ success: false, error: 'address query param is required' }, { status: 400 });
    }

    const upstreamUrl = `${CLOB_HOST}/data/proxy?address=${encodeURIComponent(ownerAddress)}`;
    try {
        const upstream = await fetch(upstreamUrl, {
            headers: { Accept: 'application/json' },
        });
        const raw = await upstream.text();

        if (!upstream.ok) {
            return new Response(raw, {
                status: upstream.status,
                headers: {
                    'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
                    'Cache-Control': 'no-store',
                },
            });
        }

        let data: any = null;
        try {
            data = JSON.parse(raw);
        } catch {
            return Response.json(
                { success: false, error: 'Invalid response from upstream trading-wallet endpoint' },
                { status: 502 },
            );
        }

        const proxyAddress = extractProxyAddress(data);

        return Response.json(
            {
                success: true,
                ownerAddress,
                walletAddress: proxyAddress,
                proxyAddress,
            },
            {
                headers: { 'Cache-Control': 'no-store' },
            },
        );
    } catch (err) {
        return Response.json(
            {
                success: false,
                error: 'Trading-wallet upstream unreachable',
                detail: String(err),
            },
            { status: 502 },
        );
    }
}