/**
 * Price service to fetch real-time and historical price data from external APIs (Binance)
 */

export interface OHLCPoint {
  time: number; // timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/**
 * Fetch historical OHLC (Klines) data from Binance
 * @param symbol e.g., 'BTCUSDT'
 * @param interval e.g., '1h', '4h', '1d'
 * @param limit number of data points
 */
export async function fetchOHLCData(
  symbol: string, 
  interval: string = '1h', 
  limit: number = 100,
  startTime?: number
): Promise<OHLCPoint[]> {
  try {
    let url = `https://api.binance.com/api/v3/klines?symbol=${symbol.toUpperCase()}&interval=${interval}&limit=${limit}`;
    if (startTime) {
      url += `&startTime=${startTime}`;
    }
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
