import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Real-time price from Binance WebSocket aggregate trade stream.
 * Pushes every trade — sub-second updates with zero polling.
 *
 * Usage:
 *   const price = useBinanceWsPrice('BTCUSDT');
 *   // price updates instantly on every Binance trade
 */
export function useBinanceWsPrice(
    symbol: string | undefined,
    enabled = true,
): number | null {
    const [price, setPrice] = useState<number | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const reconnectAttempt = useRef(0);

    const cleanup = useCallback(() => {
        if (reconnectTimer.current) {
            clearTimeout(reconnectTimer.current);
            reconnectTimer.current = null;
        }
        if (wsRef.current) {
            wsRef.current.onclose = null; // prevent reconnect on intentional close
            wsRef.current.close();
            wsRef.current = null;
        }
    }, []);

    useEffect(() => {
        if (!symbol || !enabled || typeof window === 'undefined') {
            cleanup();
            return;
        }
       const lastUpdateTime = useRef<number>(0);
       const pendingPrice = useRef<number | null>(null);
       const throttleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
       const THROTTLE_MS = 100; // Max 10 updates/second instead of per-tick

        const sym = symbol.toLowerCase();

        function connect() {
            cleanup();

           if (throttleTimer.current) {
               clearTimeout(throttleTimer.current);
               throttleTimer.current = null;
           }
            // Binance aggregate trade stream — one message per trade
            const ws = new WebSocket(
                `wss://stream.binance.com:9443/ws/${sym}@aggTrade`,
            );
            wsRef.current = ws;

            ws.onopen = () => {
       // Throttled update function
       const pushUpdate = useCallback(() => {
           if (pendingPrice.current !== null) {
               setPrice(pendingPrice.current);
               lastUpdateTime.current = Date.now();
               pendingPrice.current = null;
           }
           throttleTimer.current = null;
       }, []);
                reconnectAttempt.current = 0;
            };

            ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    // aggTrade payload: { p: "77341.18000000", ... }
                    if (data.p) {
                        setPrice(parseFloat(data.p));
                    }
                } catch {
                    // ignore malformed frames
                }
            };

            ws.onerror = () => {
                ws.close();
            };

            ws.onclose = () => {
                if (wsRef.current === ws) wsRef.current = null;
                // Exponential backoff reconnect
                const delay = Math.min(
                    1000 * 2 ** reconnectAttempt.current,
                    10000,
                ) + Math.random() * 250;
                reconnectAttempt.current += 1;
                           pendingPrice.current = parseFloat(data.p);
                           const now = Date.now();
                           const timeSinceLastUpdate = now - lastUpdateTime.current;
                       
                           // If enough time passed, push update immediately
                           if (timeSinceLastUpdate >= THROTTLE_MS) {
                               pushUpdate();
                           } else if (!throttleTimer.current) {
                               // Otherwise schedule a throttled update
                               const delay = THROTTLE_MS - timeSinceLastUpdate;
                               throttleTimer.current = setTimeout(pushUpdate, delay);
                           }
                reconnectTimer.current = setTimeout(connect, delay);
            };
        }

        connect();

        return cleanup;
    }, [symbol, enabled, cleanup]);

    return price;
}
