export async function loader() {
    const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
        Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

    function formatVolume(usd: number): string {
        if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(2)}B`;
        if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
        return `$${Math.round(usd).toLocaleString()}`;
    }

    const headers = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };

    const [eventsRes, marketsCountRes, btcRes, ethRes] = await Promise.allSettled([
        withTimeout(
            fetch('https://gamma-api.polymarket.com/events?active=true&closed=false&limit=500&order=volume&ascending=false', { headers })
                .then(r => r.json()),
            10000
        ),
        withTimeout(
            fetch('https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=1', { headers }),
            6000
        ),
        withTimeout(
            fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT').then(r => r.json()),
            5000
        ),
        withTimeout(
            fetch('https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT').then(r => r.json()),
            5000
        ),
    ]);

    // ── Events: handle both plain array and { events: [...] } shapes ──────────
    type EventItem = { volume?: string | number; volume24hr?: string | number; markets?: unknown[] };
    let events: EventItem[] = [];

    if (eventsRes.status === 'fulfilled') {
        const raw = eventsRes.value;
        events = Array.isArray(raw) ? raw : (Array.isArray(raw?.events) ? raw.events : []);
    }

    // Total all-time volume across returned events
    const totalVolumeNum = events.reduce((sum, e) => {
        const v = parseFloat(String(e.volume ?? 0));
        return sum + (isNaN(v) ? 0 : v);
    }, 0);

    // 24h volume — used to estimate traders today
    const volume24hNum = events.reduce((sum, e) => {
        const v = parseFloat(String(e.volume24hr ?? 0));
        return sum + (isNaN(v) ? 0 : v);
    }, 0);

    // Estimate traders today: 24h volume ÷ ~$65 avg trade size (Polymarket typical)
    const tradersEstimate = volume24hNum > 0 ? Math.round(volume24hNum / 65) : 0;

    // ── Market count: try x-total-count header first, fall back to nested sum ──
    let totalMarkets = 0;
    if (marketsCountRes.status === 'fulfilled') {
        const xTotal = (marketsCountRes.value as Response).headers.get('x-total-count');
        if (xTotal && parseInt(xTotal) > 0) totalMarkets = parseInt(xTotal);
    }
    if (totalMarkets === 0 && events.length > 0) {
        totalMarkets = events.reduce((sum, e) => sum + (Array.isArray(e.markets) ? e.markets.length : 1), 0);
    }

    // ── Prices ─────────────────────────────────────────────────────────────────
    const btcPrice = (btcRes.status === 'fulfilled' && (btcRes.value as any)?.price)
        ? parseFloat((btcRes.value as any).price) : null;
    const ethPrice = (ethRes.status === 'fulfilled' && (ethRes.value as any)?.price)
        ? parseFloat((ethRes.value as any).price) : null;

    return Response.json({
        totalVolume: totalVolumeNum > 0 ? formatVolume(totalVolumeNum) : null,
        totalMarkets: totalMarkets > 0 ? totalMarkets.toLocaleString() : null,
        tradersToday: tradersEstimate > 0 ? tradersEstimate.toLocaleString() : null,
        btc: btcPrice ? `$${Math.round(btcPrice).toLocaleString()}` : null,
        eth: ethPrice ? `$${Math.round(ethPrice).toLocaleString()}` : null,
    });
}
