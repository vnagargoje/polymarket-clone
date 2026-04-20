/**
 * Price service to fetch real-time and historical price data.
 * Primary source: Polymarket (Chainlink oracle) for recurring crypto markets.
 * Fallback: Binance for non-recurring/candlestick views.
 */

export interface OHLCPoint {
  time: number; // timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

// ── Polymarket Oracle Prices (Chainlink) ─────────────────────────────────────

export interface CryptoPriceData {
  openPrice: number;   // Price To Beat (at window start)
  closePrice: number;  // Current Price (live)
  timestamp: number;   // Server timestamp
  completed?: boolean;
}

export interface PriceHistoryPoint {
  timestamp: number; // Unix ms
  value: number;     // Price in USD
}

/**
 * Fetch the open/close price from Polymarket's oracle (Chainlink Data Streams).
 * Returns the EXACT same data shown on polymarket.com for recurring markets.
 * When variant is provided, the proxy merges two upstream calls so openPrice
 * comes from the variant call (correct window open) and closePrice is live.
 */
export async function fetchCryptoPrice(
  symbol: string,
  eventStartTime: string,
  variant?: string,
): Promise<CryptoPriceData | null> {
  try {
    const params = new URLSearchParams({ symbol, eventStartTime });
    if (variant) params.set('variant', variant);
    const response = await fetch(`/api/crypto/price?${params}`);
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.error(`[fetchCryptoPrice] Error for ${symbol}:`, error);
    return null;
  }
}

/**
 * Fetch timestamped price history from Polymarket's oracle for the chart.
 * Returns one data point per ~minute during the market window.
 */
export async function fetchCryptoPriceHistory(
  symbol: string,
  eventStartTime: string,
  eventEndTime?: string,
): Promise<PriceHistoryPoint[]> {
  try {
    const params = new URLSearchParams({ symbol, eventStartTime });
    if (eventEndTime) params.set('eventEndTime', eventEndTime);
    const response = await fetch(`/api/crypto/history?${params}`);
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error(`[fetchCryptoPriceHistory] Error for ${symbol}:`, error);
    return [];
  }
}

/**
 * Fetch historical OHLC (Klines) data from Binance
 * @param symbol e.g., 'BTCUSDT'
 * @param interval e.g., '1h', '4h', '1d'
 * @param limit number of data points
 * @param startTimeMs optional start time in milliseconds (to scope data to a window)
 * @param endTimeMs optional end time in milliseconds
 */
export async function fetchOHLCData(
  symbol: string, 
  interval: string = '1h', 
  limit: number = 100,
  startTimeMs?: number,
  endTimeMs?: number,
): Promise<OHLCPoint[]> {
  try {
    const params = new URLSearchParams({
      symbol: symbol.toUpperCase(),
      interval,
      limit: String(limit),
    });
    if (startTimeMs) params.set('startTime', String(startTimeMs));
    if (endTimeMs) params.set('endTime', String(endTimeMs));

    const url = `https://api.binance.com/api/v3/klines?${params}`;
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.statusText}`);
    }
    
    const data = await response.json();
    
    // Transform Binance format to OHLCPoint
    // Binance: [Open time, Open, High, Low, Close, Volume, Close time, ...]
    return data.map((item: any[]) => ({
      time: Math.floor(item[0] / 1000), // convert to seconds
      open: parseFloat(item[1]),
      high: parseFloat(item[2]),
      low: parseFloat(item[3]),
      close: parseFloat(item[4]),
      volume: parseFloat(item[5]),
    }));
  } catch (error) {
    console.error(`Error fetching OHLC data for ${symbol}:`, error);
    return [];
  }
}

/**
 * Fetch the current price of a symbol from Binance
 */
export async function fetchCurrentPrice(symbol: string): Promise<number | null> {
  try {
    const url = `https://api.binance.com/api/v3/ticker/price?symbol=${symbol.toUpperCase()}`;
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.statusText}`);
    }
    
    const data = await response.json();
    return parseFloat(data.price);
  } catch (error) {
    console.error(`Error fetching current price for ${symbol}:`, error);
    return null;
  }
}
