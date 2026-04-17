import { useEffect, useMemo, useState } from 'react';

import { clobMarketSocket, normalizeTokenIds } from '~/services/realtime/clob-market-socket';

type PriceMap = Record<string, number>;

export function useRealTimePrices(tokenIds: string[] = []) {
    const normalizedTokenIds = useMemo(() => normalizeTokenIds(tokenIds), [tokenIds]);
    const tokenIdsKey = normalizedTokenIds.join(',');
    const [prices, setPrices] = useState<PriceMap>(() => clobMarketSocket.getSnapshot(normalizedTokenIds));

    useEffect(() => {
        setPrices(clobMarketSocket.getSnapshot(normalizedTokenIds));

        if (!normalizedTokenIds.length) return;

        return clobMarketSocket.subscribe(normalizedTokenIds, setPrices);
    }, [normalizedTokenIds, tokenIdsKey]);

    return prices;
}
