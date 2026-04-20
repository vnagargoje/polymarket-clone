const DEFAULT_GAMMA_API = 'https://gamma-api.polymarket.com';
const DEFAULT_DATA_API = 'https://data-api.polymarket.com';
const DEFAULT_CLOB_API = 'https://clob.polymarket.com';

function trimTrailingSlash(value: string) {
    return value.replace(/\/+$/, '');
}

export const POLYMARKET_ENDPOINTS = {
    gammaApiBase: trimTrailingSlash(process.env.POLYMARKET_GAMMA_API_URL || DEFAULT_GAMMA_API),
    dataApiBase: trimTrailingSlash(process.env.POLYMARKET_DATA_API_URL || DEFAULT_DATA_API),
    clobApiBase: trimTrailingSlash(process.env.POLYMARKET_CLOB_API_URL || DEFAULT_CLOB_API),
};

export function isNetworkResolutionError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return /ENOTFOUND|fetch failed|getaddrinfo|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT/i.test(message);
}
