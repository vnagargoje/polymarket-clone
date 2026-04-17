/**
 * Utility functions to extract details from Polymarket data
 */

export interface MarketAssetInfo {
  symbol: string; // BTCUSDT, ETHUSDT etc (Binance symbol for price data)
  label: string; // BTC, ETH etc
  polymarketSymbol?: string; // Polymarket oracle symbol: "BTC", "ETH", "SOL", etc.
  targetPrice?: number; // The "$100,000" extracted from the title
  chainlinkStream?: string; // Chainlink data stream URL (Polymarket's resolution source)
}

const ASSET_KEYWORDS: Record<string, string> = {
  'bitcoin': 'BTCUSDT',
  'btc': 'BTCUSDT',
  'ethereum': 'ETHUSDT',
  'eth': 'ETHUSDT',
  'solana': 'SOLUSDT',
  'sol': 'SOLUSDT',
  'cardano': 'ADAUSDT',
  'ada': 'ADAUSDT',
  'ripple': 'XRPUSDT',
  'xrp': 'XRPUSDT',
  'dogecoin': 'DOGEUSDT',
  'doge': 'DOGEUSDT',
};

// Chainlink Data Stream URLs — Polymarket's resolution source for recurring crypto markets
const CHAINLINK_STREAMS: Record<string, string> = {
  'bitcoin': 'https://data.chain.link/streams/btc-usd',
  'btc': 'https://data.chain.link/streams/btc-usd',
  'ethereum': 'https://data.chain.link/streams/eth-usd',
  'eth': 'https://data.chain.link/streams/eth-usd',
  'solana': 'https://data.chain.link/streams/sol-usd',
  'sol': 'https://data.chain.link/streams/sol-usd',
  'xrp': 'https://data.chain.link/streams/xrp-usd',
  'ripple': 'https://data.chain.link/streams/xrp-usd',
  'dogecoin': 'https://data.chain.link/streams/doge-usd',
  'doge': 'https://data.chain.link/streams/doge-usd',
  'cardano': 'https://data.chain.link/streams/ada-usd',
  'ada': 'https://data.chain.link/streams/ada-usd',
};

// Polymarket oracle symbols — used by /api/crypto/crypto-price
const POLYMARKET_SYMBOLS: Record<string, string> = {
  'bitcoin': 'BTC',
  'btc': 'BTC',
  'ethereum': 'ETH',
  'eth': 'ETH',
  'solana': 'SOL',
  'sol': 'SOL',
  'xrp': 'XRP',
  'ripple': 'XRP',
  'dogecoin': 'DOGE',
  'doge': 'DOGE',
  'cardano': 'ADA',
  'ada': 'ADA',
  'bnb': 'BNB',
  'sui': 'SUI',
  'hype': 'HYPE',
  'hyperliquid': 'HYPE',
};

/**
 * Identify the underlying crypto asset from the market title/description
 */
export function getUnderlyingAsset(title: string = '', category: string = ''): MarketAssetInfo | null {
  const content = (title + ' ' + category).toLowerCase();
  
  for (const [key, symbol] of Object.entries(ASSET_KEYWORDS)) {
    if (content.includes(key)) {
      return {
        symbol,
        label: key.toUpperCase(),
        polymarketSymbol: POLYMARKET_SYMBOLS[key],
        chainlinkStream: CHAINLINK_STREAMS[key],
      };
    }
  }
  
  return null;
}

/**
 * Extract the "price to beat" (target price) from a market title using regex
 * e.g. "Will BTC hit $100,000?" -> 100000
 */
export function extractTargetPrice(title: string = ''): number | null {
  // Regex for $ followed by numbers, potentially with commas
  const match = title.match(/\$(\d{1,3}(,\d{3})*(\.\d+)?)/);
  if (match && match[1]) {
    return parseFloat(match[1].replace(/,/g, ''));
  }
  return null;
}
