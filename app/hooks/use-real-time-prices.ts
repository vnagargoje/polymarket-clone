import { useEffect, useRef, useState, useCallback } from 'react';

// Types for the CLOB WebSocket messages
type MarketMessage = {
    event_type: 'book' | 'price_change' | 'last_trade_price';
    asset_id: string;
    price?: string;
    side?: 'buy' | 'sell';
    size?: string;
    timestamp?: string;
};

type PriceMap = Record<string, number>;

const CLOB_WS_URL = 'wss://ws-subscriptions-clob.polymarket.com';

export function useRealTimePrices(tokenIds: string[] = []) {
    const [prices, setPrices] = useState<PriceMap>({});
    const wsRef = useRef<WebSocket | null>(null);
    const retryTimeoutRef = useRef<any>(null);
    const isConnected = useRef(false);

    // Memoize the token IDs to prevent unnecessary effect triggers
    const tokenIdsString = tokenIds.sort().join(',');

    const connect = useCallback(() => {
        if (!tokenIds.length) return;
        if (wsRef.current?.readyState === WebSocket.OPEN) return;

        const ws = new WebSocket(CLOB_WS_URL);
        wsRef.current = ws;

        ws.onopen = () => {
            isConnected.current = true;

            // Subscribe to market updates using the correct format
            const msg = {
                type: 'subscribe',
                assets: Array.from(tokenIds),
                channels: ['book']
            };
            ws.send(JSON.stringify(msg));
        };

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);

                // Content is usually an array of updates
                const updates = Array.isArray(data) ? data : [data];

                const newPrices: PriceMap = {};
                let hasUpdates = false;

                updates.forEach((update: any) => {
                    if (update.asset_id) {
                        // Priority: Calculate mid from book > mid field > price field
                        if (update.asks && update.asks.length > 0 && update.bids && update.bids.length > 0) {
                            newPrices[update.asset_id] = (parseFloat(update.asks[0].price) + parseFloat(update.bids[0].price)) / 2;
                            hasUpdates = true;
                        } else if (update.mid) {
                            newPrices[update.asset_id] = parseFloat(update.mid);
                            hasUpdates = true;
                        } else if (update.price) {
                            newPrices[update.asset_id] = parseFloat(update.price);
                            hasUpdates = true;
                        } else if (update.asks && update.asks.length > 0) {
                            newPrices[update.asset_id] = parseFloat(update.asks[0].price);
                            hasUpdates = true;
                        } else if (update.bids && update.bids.length > 0) {
                            newPrices[update.asset_id] = parseFloat(update.bids[0].price);
                            hasUpdates = true;
                        }
                    }
                });

                if (hasUpdates) {
                    setPrices(prev => ({
                        ...prev,
                        ...newPrices
                    }));
                }

            } catch (err) {
                // Silently skip corrupted messages
            }
        };

        ws.onclose = () => {
            isConnected.current = false;
            wsRef.current = null;
            // Retry connection after delay
            retryTimeoutRef.current = setTimeout(connect, 3000);
        };

        ws.onerror = (err) => {
            ws.close();
        };

    }, [tokenIdsString]); // Re-connect only if token IDs change

    useEffect(() => {
        if (tokenIds.length > 0) {
            connect();

            // Immediate Fetch (On Mount)
            const initialFetch = async () => {
                try {
                    const idsParam = tokenIds.join(',');
                    const response = await fetch(`/api/live-price/${idsParam}`);
                    if (response.ok) {
                        const newPrices = await response.json();
                        setPrices(prev => ({ ...prev, ...newPrices }));
                    }
                } catch (err) {
                    // Fail silently during initial fetch
                }
            };
            initialFetch();
        }

        // --- Polling Fallback ---
        // If WebSocket fails (e.g. geo-blocked), poll as a backup every 15s
        const pollInterval = setInterval(async () => {
            if (!isConnected.current && tokenIds.length > 0) {
                try {
                    const idsParam = tokenIds.join(',');
                    const response = await fetch(`/api/live-price/${idsParam}`);
                    if (response.ok) {
                        const newPrices = await response.json();
                        setPrices(prev => ({ ...prev, ...newPrices }));
                    }
                } catch (err) {
                    // Silently fail polling
                }
            }
        }, 15000);

        return () => {
            if (wsRef.current) {
                wsRef.current.close();
            }
            if (retryTimeoutRef.current) {
                clearTimeout(retryTimeoutRef.current);
            }
            clearInterval(pollInterval);
        };
    }, [connect, tokenIdsString]);

    return prices;
}
