type PriceMap = Record<string, number>;

type Listener = {
    tokenIds: Set<string>;
    callback: (prices: PriceMap) => void;
};

const CLOB_WS_URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
const POLL_INTERVAL_MS = 15000;
const MAX_RECONNECT_DELAY_MS = 10000;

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

class ClobMarketSocketManager {
    private socket: WebSocket | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private pollTimer: ReturnType<typeof setInterval> | null = null;
    private flushTimer: ReturnType<typeof setTimeout> | null = null;
    private listeners = new Map<number, Listener>();
    private latestPrices = new Map<string, number>();
    private subscribedTokenIds = new Set<string>();
    private pendingAssetIds = new Set<string>();
    private isConnected = false;
    private nextListenerId = 1;
    private reconnectAttempt = 0;

    subscribe(tokenIds: string[], callback: (prices: PriceMap) => void) {
        const normalizedTokenIds = normalizeTokenIds(tokenIds);
        if (!normalizedTokenIds.length) {
            callback({});
            return () => undefined;
        }

        const listenerId = this.nextListenerId++;
        this.listeners.set(listenerId, {
            tokenIds: new Set(normalizedTokenIds),
            callback,
        });

        callback(this.getSnapshot(normalizedTokenIds));
        this.refreshSubscriptions();

        return () => {
            this.listeners.delete(listenerId);
            this.refreshSubscriptions();
        };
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

        for (const listener of this.listeners.values()) {
            for (const tokenId of listener.tokenIds) nextTokenIds.add(tokenId);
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
        };

        socket.onmessage = (event) => {
            this.handleMessage(event.data);
        };

        socket.onerror = () => {
            socket.close();
        };

        socket.onclose = () => {
            if (this.socket === socket) this.socket = null;
            this.isConnected = false;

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

        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }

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
                    const nextPrice = parseNumericPrice(priceChange.price) ?? getMidpoint(priceChange.best_bid, priceChange.best_ask);
                    this.updatePrice(priceChange.asset_id, nextPrice);
                }
                break;
            }
            case 'last_trade_price':
                this.updatePrice(payload.asset_id, parseNumericPrice(payload.price));
                break;
            case 'best_bid_ask':
                this.updatePrice(payload.asset_id, getMidpoint(payload.best_bid, payload.best_ask));
                break;
            case 'book': {
                const bestAsk = Array.isArray(payload.asks) ? payload.asks[0]?.price : undefined;
                const bestBid = Array.isArray(payload.bids) ? payload.bids[0]?.price : undefined;
                this.updatePrice(payload.asset_id, getMidpoint(bestBid, bestAsk));
                break;
            }
            default:
                break;
        }
    }

    private updatePrice(assetId: unknown, nextPrice: number | null) {
        if (typeof assetId !== 'string' || !assetId || nextPrice === null) return;

        const currentPrice = this.latestPrices.get(assetId);
        if (currentPrice === nextPrice) return;

        this.latestPrices.set(assetId, nextPrice);
        this.pendingAssetIds.add(assetId);
        this.scheduleFlush();
    }

    private scheduleFlush() {
        if (this.flushTimer) return;

        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            this.flushPendingPrices();
        }, 16);
    }

    private flushPendingPrices() {
        if (!this.pendingAssetIds.size) return;

        const changedAssetIds = new Set(this.pendingAssetIds);
        this.pendingAssetIds.clear();

        for (const listener of this.listeners.values()) {
            let hasRelevantChange = false;
            const snapshot: PriceMap = {};

            for (const tokenId of listener.tokenIds) {
                const price = this.latestPrices.get(tokenId);
                if (price !== undefined) snapshot[tokenId] = price;
                if (!hasRelevantChange && changedAssetIds.has(tokenId)) hasRelevantChange = true;
            }

            if (hasRelevantChange) listener.callback(snapshot);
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

export const clobMarketSocket = new ClobMarketSocketManager();
export { normalizeTokenIds };