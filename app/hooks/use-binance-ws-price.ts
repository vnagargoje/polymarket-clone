import { useEffect, useRef, useState } from 'react';

/**
 * Real-time price from Binance WebSocket aggregate trade stream.
 *
 * Internal behaviour (Phase 1 stabilisation):
 * - Latest trade price is held in a ref; React state is only updated at most
 *   once per animation frame (~60fps cap), preventing the sub-millisecond
 *   flicker that occurs when Binance bursts multiple trades per ms.
 * - `setState` is skipped entirely when the new price equals the last value
 *   rendered, so consumers don't re-render on duplicate frames.
 *
 * Usage:
 *   const price = useBinanceWsPrice('BTCUSDT');
 */
export function useBinanceWsPrice(
    symbol: string | undefined,
    enabled = true,
): number | null {
    const [price, setPrice] = useState<number | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const reconnectAttempt = useRef(0);
    const rafHandle = useRef<number | null>(null);
    const pendingPrice = useRef<number | null>(null);
    const lastEmittedPrice = useRef<number | null>(null);

    useEffect(() => {
        if (!symbol || !enabled || typeof window === 'undefined') return;

        const sym = symbol.toLowerCase();
        let isActive = true;

        const cancelFrame = () => {
            if (rafHandle.current !== null) {
                if (typeof window.cancelAnimationFrame === 'function') {
                    window.cancelAnimationFrame(rafHandle.current);
                } else {
                    clearTimeout(rafHandle.current as unknown as ReturnType<typeof setTimeout>);
                }
                rafHandle.current = null;
            }
        };

        const scheduleFlush = () => {
            if (rafHandle.current !== null) return;
            const schedule = (cb: FrameRequestCallback) =>
                typeof window.requestAnimationFrame === 'function'
                    ? window.requestAnimationFrame(cb)
                    : (setTimeout(cb as unknown as () => void, 16) as unknown as number);
            rafHandle.current = schedule(() => {
                rafHandle.current = null;
                if (!isActive) return;
                const next = pendingPrice.current;
                if (next === null) return;
                if (lastEmittedPrice.current === next) return;
                lastEmittedPrice.current = next;
                setPrice(next);
            });
        };

        const cleanup = () => {
            isActive = false;
            if (reconnectTimer.current) {
                clearTimeout(reconnectTimer.current);
                reconnectTimer.current = null;
            }
            cancelFrame();
            if (wsRef.current) {
                wsRef.current.onclose = null; // prevent reconnect on intentional close
                wsRef.current.close();
                wsRef.current = null;
            }
        };

        function connect() {
            if (!isActive) return;
            if (wsRef.current) {
                wsRef.current.onclose = null;
                wsRef.current.close();
                wsRef.current = null;
            }

            const ws = new WebSocket(
                `wss://stream.binance.com:9443/ws/${sym}@aggTrade`,
            );
            wsRef.current = ws;

            ws.onopen = () => {
                reconnectAttempt.current = 0;
            };

            ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    // aggTrade payload: { p: "77341.18000000", ... }
                    if (typeof data?.p !== 'string') return;
                    const parsed = parseFloat(data.p);
                    if (!Number.isFinite(parsed)) return;
                    pendingPrice.current = parsed;
                    scheduleFlush();
                } catch {
                    // ignore malformed frames
                }
            };

            ws.onerror = () => {
                ws.close();
            };

            ws.onclose = () => {
                if (wsRef.current === ws) wsRef.current = null;
                if (!isActive) return;
                const delay = Math.min(
                    1000 * 2 ** reconnectAttempt.current,
                    10000,
                ) + Math.random() * 250;
                reconnectAttempt.current += 1;
                reconnectTimer.current = setTimeout(connect, delay);
            };
        }

        connect();

        return cleanup;
    }, [symbol, enabled]);

    return price;
}
