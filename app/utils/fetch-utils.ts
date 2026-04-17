const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'PolymarketWeb/1.0' };

export async function fetchWithRetry(url: string, options: RequestInit = {}, retries = 3, backoff = 1000) {
    let lastError: any;
    
    for (let i = 0; i < retries; i++) {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 10000); // 10s timeout
            
            const response = await fetch(url, {
                ...options,
                headers: { ...HEADERS, ...options.headers },
                signal: controller.signal
            });
            
            clearTimeout(id);
            
            if (response.ok) return response;
            if (response.status === 429) { // Rate limited
                const wait = backoff * Math.pow(2, i);
                await new Promise(resolve => setTimeout(resolve, wait));
                continue;
            }
            
            return response; // Return even if not ok (404, 500 etc) to let caller handle
        } catch (err: any) {
            lastError = err;
            if (err.name === 'AbortError' || err.message.includes('fetch failed') || err.message.includes('timeout')) {
                const wait = backoff * Math.pow(2, i);
                await new Promise(resolve => setTimeout(resolve, wait));
                continue;
            }
            throw err;
        }
    }
    
    throw lastError;
}
