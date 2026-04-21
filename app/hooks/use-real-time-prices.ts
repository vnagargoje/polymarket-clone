import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { clobMarketSocket, normalizeTokenIds, type PriceMap } from '~/services/realtime/clob-market-socket';

/**
 * Subscribe to live prices for a group of CLOB token IDs.
 * Returns a `{ tokenId: price }` map that is only re-created when one of the
 * subscribed tokens actually changes, so consumers re-render only then.
 */
export function useRealTimePrices(tokenIds: string[] = []): PriceMap {
    const normalizedTokenIds = useMemo(() => normalizeTokenIds(tokenIds), [tokenIds]);
    const tokenIdsKey = normalizedTokenIds.join(',');

    const [prices, setPrices] = useState<PriceMap>(() =>
        clobMarketSocket.getSnapshot(normalizedTokenIds),
    );

    useEffect(() => {
        setPrices(clobMarketSocket.getSnapshot(normalizedTokenIds));

        if (!normalizedTokenIds.length) return;

        return clobMarketSocket.subscribe(normalizedTokenIds, setPrices);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tokenIdsKey]);

    return prices;
}

/**
 * Subscribe to the live price of a single CLOB token. Any other token moving
 * on the socket does NOT cause this consumer to re-render.
 *
 * Prefer this over `useRealTimePrices([tokenId])` in hot paths.
 */
export function useLivePrice(tokenId: string | undefined | null): number | undefined {
    const trimmed = tokenId?.trim() || '';

    const subscribe = useCallback(
        (notify: () => void) => {
            if (!trimmed) return () => undefined;
            return clobMarketSocket.subscribeToken(trimmed, notify);
        },
        [trimmed],
    );

    const getSnapshot = useCallback(
        () => (trimmed ? clobMarketSocket.getPrice(trimmed) : undefined),
        [trimmed],
    );

    // `useSyncExternalStore` does not cause a re-render when getSnapshot
    // returns the same reference / primitive as the previous render. For
    // primitive numbers that means React bails out automatically.
    return useSyncExternalStore(subscribe, getSnapshot, () => undefined);
}

/**
 * Same contract as `useLivePrice` but falls back to an initial price when the
 * socket has not yet delivered a value for the given token.
 */
export function useLivePriceWithFallback(
    tokenId: string | undefined | null,
    fallback: number | undefined,
): number | undefined {
    const live = useLivePrice(tokenId);
    const ref = useRef(fallback);
    ref.current = fallback;
    return live ?? ref.current;
}
