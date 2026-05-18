type PriceMap = Record<string, number>;

type MapListener = {
    tokenIds: Set<string>;
    callback: (prices: PriceMap) => void;
    lastSnapshot: PriceMap;
};

type TokenListener = {
    tokenId: string;
    callback: (price: number | undefined) => void;
};

const CLOB_WS_URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
const POLL_INTERVAL_MS = 15000;
const MAX_RECONNECT_DELAY_MS = 10000;
const PING_INTERVAL_MS = 10000;
// Minimum gap between emissions to React consumers. Polymarket tick size is
// 0.01 (and as fine as 0.0001) — no human trader needs updates faster than
// ~3/sec. This single knob is what stops the visible flicker on grids of
// market cards when dozens of tokens stream at once.
const FLUSH_THROTTLE_MS = 350;
// CLOB tick sizes range from 0.01 to 0.0001. Quantising to 4 decimals removes
// the sub-tick midpoint noise produced by (bid+ask)/2 without losing any
// real price movement the UI could ever display.
const PRICE_QUANTUM = 10_000;

function quantizePrice(price: number): number {
    return Math.round(price * PRICE_QUANTUM) / PRICE_QUANTUM;
}

function normalizeTokenIds(tokenIds: string[]): string[] {
    return [...new Set(tokenIds.map((tokenId) => tokenId.trim()).filter(Boolean))].sort();
}

function parseNumericPrice(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

function getMidpoint(bestBid: unknown, bestAsk: unknown): number | null {
    const bid = parseNumericPrice(bestBid);
    const ask = parseNumericPrice(bestAsk);

    if (bid !== null && ask !== null) return (bid + ask) / 2;
    return ask ?? bid;
}

function scheduleAnimationFrame(callback: () => void): number {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        return window.requestAnimationFrame(callback);
    }
    return setTimeout(callback, 16) as unknown as number;
}

function cancelScheduledFrame(handle: number) {
    if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(handle);
        return;
    }
    clearTimeout(handle as unknown as ReturnType<typeof setTimeout>);
}

class ClobMarketSocketManager {
    private socket: WebSocket | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private pollTimer: ReturnType<typeof setInterval> | null = null;
    private pingTimer: ReturnType<typeof setInterval> | null = null;
    private flushHandle: number | null = null;
    private flushTimer: ReturnType<typeof setTimeout> | null = null;
    private lastFlushAt = 0;
    private mapListeners = new Map<number, MapListener>();
    private tokenListeners = new Map<number, TokenListener>();
    private tokenListenersByTokenId = new Map<string, Set<number>>();
    private latestPrices = new Map<string, number>();
    private latestBids = new Map<string, number>();
    private latestAsks = new Map<string, number>();
    private subscribedTokenIds = new Set<string>();
    private pendingAssetIds = new Set<string>();
    private isConnected = false;
    private nextListenerId = 1;
    private reconnectAttempt = 0;

    /**
     * Subscribe to a group of token IDs. The callback fires with a snapshot of
     * the subscribed subset whenever any of the tokens changes.
     * The snapshot object reference is only produced when a relevant change
     * happened, so `setState(snapshot)` in React consumers is a no-op when
     * nothing in their subset moved.
     */
    subscribe(tokenIds: string[], callback: (prices: PriceMap) => void) {
        const normalizedTokenIds = normalizeTokenIds(tokenIds);
        if (!normalizedTokenIds.length) {
            callback({});
            return () => undefined;
        }

        const listenerId = this.nextListenerId++;
        const initialSnapshot = this.getSnapshot(normalizedTokenIds);
        this.mapListeners.set(listenerId, {
            tokenIds: new Set(normalizedTokenIds),
            callback,
            lastSnapshot: initialSnapshot,
        });

        callback(initialSnapshot);
        this.refreshSubscriptions();

        return () => {
            this.mapListeners.delete(listenerId);
            this.refreshSubscriptions();
        };
    }

    /**
     * Subscribe to a single token. Fires with just the latest price number (or
     * undefined if not yet received). Cheaper than `subscribe()` when the
     * consumer only cares about one token — enables per-token re-render
     * scoping in React via `useSyncExternalStore`.
     */
    subscribeToken(tokenId: string, callback: (price: number | undefined) => void) {
        const normalized = tokenId?.trim();
        if (!normalized) {
            callback(undefined);
            return () => undefined;
        }

        const listenerId = this.nextListenerId++;
        this.tokenListeners.set(listenerId, { tokenId: normalized, callback });

        let bucket = this.tokenListenersByTokenId.get(normalized);
        if (!bucket) {
            bucket = new Set();
            this.tokenListenersByTokenId.set(normalized, bucket);
        }
        bucket.add(listenerId);

        callback(this.latestPrices.get(normalized));
        this.refreshSubscriptions();

        return () => {
            this.tokenListeners.delete(listenerId);
            const b = this.tokenListenersByTokenId.get(normalized);
            if (b) {
                b.delete(listenerId);
                if (!b.size) this.tokenListenersByTokenId.delete(normalized);
            }
            this.refreshSubscriptions();
        };
    }

    getPrice(tokenId: string): number | undefined {
        return this.latestPrices.get(tokenId.trim());
    }

    getSnapshot(tokenIds: string[]): PriceMap {
        const snapshot: PriceMap = {};

        for (const tokenId of normalizeTokenIds(tokenIds)) {
            const price = this.latestPrices.get(tokenId);
            if (price !== undefined) snapshot[tokenId] = price;
        }

        return snapshot;
    }

    private refreshSubscriptions() {
        const nextTokenIds = new Set<string>();

        for (const listener of this.mapListeners.values()) {
            for (const tokenId of listener.tokenIds) nextTokenIds.add(tokenId);
        }
        for (const tokenId of this.tokenListenersByTokenId.keys()) {
            nextTokenIds.add(tokenId);
        }

        const hasSubscribers = nextTokenIds.size > 0;
        const subscriptionsChanged = this.didSubscriptionsChange(nextTokenIds);
        this.subscribedTokenIds = nextTokenIds;

        if (!hasSubscribers) {
            this.stopPolling();
            this.disconnect();
            return;
        }

        if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
            this.connect();
        } else if (subscriptionsChanged && this.socket.readyState === WebSocket.OPEN) {
            this.sendSubscription();
        }

        if (this.isConnected) {
            this.stopPolling();
        } else {
            this.ensurePolling();
        }
    }

    private didSubscriptionsChange(nextTokenIds: Set<string>) {
        if (nextTokenIds.size !== this.subscribedTokenIds.size) return true;

        for (const tokenId of nextTokenIds) {
            if (!this.subscribedTokenIds.has(tokenId)) return true;
        }

        return false;
    }

    private connect() {
        if (typeof window === 'undefined') return;
        if (!this.subscribedTokenIds.size) return;
        if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
            return;
        }

        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        const socket = new WebSocket(CLOB_WS_URL);
        this.socket = socket;

        socket.onopen = () => {
            this.isConnected = true;
            this.reconnectAttempt = 0;
            this.stopPolling();
            this.sendSubscription();
            this.startPing();
        };

        socket.onmessage = (event) => {
            // Polymarket server may send PONG as plain text — ignore non-JSON.
            const data = event.data;
            if (typeof data === 'string' && (data === 'PONG' || data === 'pong')) return;
            this.handleMessage(data);
        };

        socket.onerror = () => {
            socket.close();
        };

        socket.onclose = () => {
            if (this.socket === socket) this.socket = null;
            this.isConnected = false;
            this.stopPing();

            if (this.subscribedTokenIds.size > 0) {
                this.ensurePolling();
                this.scheduleReconnect();
            }
        };
    }

    private disconnect() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        if (this.flushHandle !== null) {
            cancelScheduledFrame(this.flushHandle);
            this.flushHandle = null;
        }
        if (this.flushTimer !== null) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }

        this.stopPing();
        this.isConnected = false;

        if (this.socket) {
            const activeSocket = this.socket;
            this.socket = null;
            activeSocket.close();
        }
    }

    private scheduleReconnect() {
        if (typeof window === 'undefined') return;
        if (this.reconnectTimer || !this.subscribedTokenIds.size) return;

        const jitter = Math.floor(Math.random() * 250);
        const delay = Math.min(1000 * 2 ** this.reconnectAttempt, MAX_RECONNECT_DELAY_MS) + jitter;
        this.reconnectAttempt += 1;

        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
        }, delay);
    }

    private sendSubscription() {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN || !this.subscribedTokenIds.size) return;

        this.socket.send(JSON.stringify({
            type: 'market',
            assets_ids: [...this.subscribedTokenIds],
            custom_feature_enabled: true,
        }));
    }

    private startPing() {
        this.stopPing();
        this.pingTimer = setInterval(() => {
            if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                try { this.socket.send('PING'); } catch { /* ignore */ }
            }
        }, PING_INTERVAL_MS);
    }

    private stopPing() {
        if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
        }
    }

    private handleMessage(rawMessage: unknown) {
        try {
            const parsedMessage = typeof rawMessage === 'string' ? JSON.parse(rawMessage) : rawMessage;
            const payloads = Array.isArray(parsedMessage) ? parsedMessage : [parsedMessage];

            for (const payload of payloads) {
                this.handlePayload(payload);
            }
        } catch {
            // Ignore malformed websocket frames.
        }
    }

    private handlePayload(payload: any) {
        if (!payload || typeof payload !== 'object') return;

        switch (payload.event_type) {
            case 'price_change': {
                const priceChanges = Array.isArray(payload.price_changes) ? payload.price_changes : [];
                for (const priceChange of priceChanges) {
                    const assetId = priceChange.asset_id;
                    if (typeof assetId !== 'string') continue;

                    const newBid = parseNumericPrice(priceChange.best_bid);
                    const newAsk = parseNumericPrice(priceChange.best_ask);

                    // Ignore 0 and 1 which indicate an empty book side (prevents 0.50 snaps)
                    if (newBid !== null && newBid > 0) this.latestBids.set(assetId, newBid);
                    if (newAsk !== null && newAsk < 1) this.latestAsks.set(assetId, newAsk);

                    const bid = this.latestBids.get(assetId);
                    const ask = this.latestAsks.get(assetId);

                    let nextPrice = null;
                    if (bid !== undefined && ask !== undefined) {
                        // If spread is > 20 cents, it's a momentary liquidity vacuum sweep (bots at 0.01 / 0.99).
                        // Freeze on the last valid price to prevent 0.50 flashing.
                        if (ask - bid > 0.20 && this.latestPrices.has(assetId)) {
                            nextPrice = this.latestPrices.get(assetId)!;
                        } else {
                            nextPrice = (bid + ask) / 2;
                        }
                    }
                    else if (ask !== undefined) nextPrice = ask;
                    else if (bid !== undefined) nextPrice = bid;

                    if (nextPrice !== null) {
                        this.updatePrice(assetId, nextPrice);
                    }
                }
                break;
            }
            case 'last_trade_price':
                // IGNORE: Using last_trade_price causes the UI to violently zig-zag between 
                // the book midpoint and the bid/ask price whenever a trade occurs.
                // this.updatePrice(payload.asset_id, parseNumericPrice(payload.price));
                break;
            case 'best_bid_ask': {
                const assetId = payload.asset_id;
                if (typeof assetId !== 'string') break;

                const newBid = parseNumericPrice(payload.best_bid);
                const newAsk = parseNumericPrice(payload.best_ask);

                // Ignore 0 and 1 which indicate an empty book side (prevents 0.50 snaps)
                if (newBid !== null && newBid > 0) this.latestBids.set(assetId, newBid);
                if (newAsk !== null && newAsk < 1) this.latestAsks.set(assetId, newAsk);

                const bid = this.latestBids.get(assetId);
                const ask = this.latestAsks.get(assetId);

                let nextPrice = null;
                if (bid !== undefined && ask !== undefined) {
                    if (ask - bid > 0.20 && this.latestPrices.has(assetId)) {
                        nextPrice = this.latestPrices.get(assetId)!;
                    } else {
                        nextPrice = (bid + ask) / 2;
                    }
                }
                else if (ask !== undefined) nextPrice = ask;
                else if (bid !== undefined) nextPrice = bid;

                if (nextPrice !== null) {
                    this.updatePrice(assetId, nextPrice);
                }
                break;
            }
            case 'book': {
                const assetId = payload.asset_id;
                if (typeof assetId !== 'string') break;

                const bestAsk = Array.isArray(payload.asks) ? parseNumericPrice(payload.asks[0]?.price) : null;
                const bestBid = Array.isArray(payload.bids) ? parseNumericPrice(payload.bids[0]?.price) : null;

                // Ignore 0 and 1 which indicate an empty book side (prevents 0.50 snaps)
                if (bestBid !== null && bestBid > 0) this.latestBids.set(assetId, bestBid);
                if (bestAsk !== null && bestAsk < 1) this.latestAsks.set(assetId, bestAsk);

                const bid = this.latestBids.get(assetId);
                const ask = this.latestAsks.get(assetId);

                let nextPrice = null;
                if (bid !== undefined && ask !== undefined) {
                    if (ask - bid > 0.20 && this.latestPrices.has(assetId)) {
                        nextPrice = this.latestPrices.get(assetId)!;
                    } else {
                        nextPrice = (bid + ask) / 2;
                    }
                }
                else if (ask !== undefined) nextPrice = ask;
                else if (bid !== undefined) nextPrice = bid;

                if (nextPrice !== null) {
                    this.updatePrice(assetId, nextPrice);
                }
                break;
            }
            default:
                break;
        }
    }

    private updatePrice(assetId: unknown, nextPrice: number | null) {
        if (typeof assetId !== 'string' || !assetId || nextPrice === null) return;

        const quantized = quantizePrice(nextPrice);
        const currentPrice = this.latestPrices.get(assetId);
        // Dedupe at tick-size granularity — sub-tick jitter from (bid+ask)/2
        // never reaches consumers.
        if (currentPrice === quantized) return;

        this.latestPrices.set(assetId, quantized);
        this.pendingAssetIds.add(assetId);
        this.scheduleFlush();
    }

    private scheduleFlush() {
        if (this.flushHandle !== null || this.flushTimer !== null) return;

        const elapsed = Date.now() - this.lastFlushAt;
        if (elapsed >= FLUSH_THROTTLE_MS) {
            // Enough time has passed — flush on the next animation frame for
            // smooth paint alignment.
            this.flushHandle = scheduleAnimationFrame(() => {
                this.flushHandle = null;
                this.lastFlushAt = Date.now();
                this.flushPendingPrices();
            });
            return;
        }

        // Within throttle window — defer the flush until the window elapses.
        const wait = FLUSH_THROTTLE_MS - elapsed;
        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            this.lastFlushAt = Date.now();
            this.flushPendingPrices();
        }, wait);
    }

    private flushPendingPrices() {
        if (!this.pendingAssetIds.size) return;

        const changedAssetIds = this.pendingAssetIds;
        this.pendingAssetIds = new Set();

        // Per-token listeners — only fire for tokens that actually changed.
        for (const assetId of changedAssetIds) {
            const bucket = this.tokenListenersByTokenId.get(assetId);
            if (!bucket || !bucket.size) continue;
            const price = this.latestPrices.get(assetId);
            for (const listenerId of bucket) {
                const listener = this.tokenListeners.get(listenerId);
                if (listener) listener.callback(price);
            }
        }

        // Map listeners — only fire when a listener's own subset moved AND
        // at least one price in that subset has a different quantized value
        // from what the listener last saw. Without this second check we
        // create a new snapshot object per tick which re-renders every
        // subscribed component even when no displayed value changed.
        for (const listener of this.mapListeners.values()) {
            let changedForListener = false;
            for (const tokenId of listener.tokenIds) {
                if (!changedAssetIds.has(tokenId)) continue;
                const next = this.latestPrices.get(tokenId);
                if (next === undefined) continue;
                if (listener.lastSnapshot[tokenId] !== next) {
                    changedForListener = true;
                    break;
                }
            }
            if (!changedForListener) continue;

            const snapshot: PriceMap = {};
            for (const tokenId of listener.tokenIds) {
                const price = this.latestPrices.get(tokenId);
                if (price !== undefined) snapshot[tokenId] = price;
            }
            listener.lastSnapshot = snapshot;
            listener.callback(snapshot);
        }
    }

    private ensurePolling() {
        if (typeof window === 'undefined') return;
        if (this.pollTimer || this.isConnected || !this.subscribedTokenIds.size) return;

        const poll = async () => {
            if (this.isConnected || !this.subscribedTokenIds.size) return;

            try {
                const tokenIds = [...this.subscribedTokenIds];
                const response = await fetch(`/api/live-price/${tokenIds.join(',')}`);
                if (!response.ok) return;

                const prices = await response.json();
                for (const [assetId, price] of Object.entries(prices)) {
                    this.updatePrice(assetId, parseNumericPrice(price));
                }
            } catch {
                // Keep the last successful snapshot and try again on the next interval.
            }
        };

        void poll();
        this.pollTimer = setInterval(() => {
            void poll();
        }, POLL_INTERVAL_MS);
    }

    private stopPolling() {
        if (!this.pollTimer) return;
        clearInterval(this.pollTimer);
        this.pollTimer = null;
    }
}

// Module-level singleton. React 18 StrictMode double-mount is fine: listeners
// are tracked by incremental IDs and the constructor is not re-run across
// mounts because the module is evaluated once.
export const clobMarketSocket = new ClobMarketSocketManager();
export { normalizeTokenIds };
export type { PriceMap };
