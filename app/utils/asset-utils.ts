/**
 * Utility functions to extract details from Polymarket data
 */

export interface MarketAssetInfo {
  symbol: string; // BTCUSDT, ETHUSDT etc
  label: string; // BTC, ETH etc
  targetPrice?: number; // The "$100,000" extracted from the title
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
