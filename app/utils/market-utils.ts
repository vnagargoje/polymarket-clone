import { Market } from '~/types';

export interface DisplayTitle {
    main: string;
    sub: string;
}

function getTagSlug(tag: unknown): string {
    if (typeof tag === 'string') return tag;
    if (tag && typeof tag === 'object' && 'slug' in tag) {
        const slug = (tag as { slug?: unknown }).slug;
        return typeof slug === 'string' ? slug : '';
    }
    return '';
}

/**
 * Detects if a market is recurring (Up/Down, timeframe-based).
 */
export function isRecurringMarket(market?: Market): boolean {
    if (!market) return false;
    if (market.isRecurring === true) return true;
    
    const t = market.title || '';
    const isUpDown = /up\s+or\s+down/i.test(t);
    if (!isUpDown) {
        // Also check tags for recurring indicators
        const hasRecurringTag = market.tags?.some((tag) => {
            const slug = getTagSlug(tag).toLowerCase();
            return slug === 'up-or-down' || slug === 'recurring';
        });
        if (!hasRecurringTag) return false;
    }

    // Match "5 Minutes", "1 Day", "Hourly", "4:05AM-4:10AM", or "7AM ET" style
    return /(\d+\s*min|1\s*day|hourly|\d+\s*hour)/i.test(t) || 
           /\d{1,2}:\d{2}(?:AM|PM)-\d{1,2}:\d{2}(?:AM|PM)/i.test(t) || 
           /\d{1,2}(?:AM|PM)\s*ET/i.test(t);
}

/**
 * Splits a market title into a main title and a subtitle (e.g. for crypto markets)
 * matching Polymarket production UI.
 */
export function getMarketDisplayTitle(market?: Market): DisplayTitle {
    if (!market?.title) return { main: '', sub: '' };

    const isDirectional = isRecurringMarket(market);

    if (isDirectional) {
        const parts = market.title.split(' - ');
        if (parts.length >= 2) {
            const main = parts[0];
            const sub = parts[1];

            const durationTag = market.tags?.find((tag) => {
                const slug = getTagSlug(tag);
                return ['5M', '15M', '1H', '4H', '1D'].includes(slug.toUpperCase());
            });

            let durationText = '';
            if (durationTag) {
                const slug = getTagSlug(durationTag).toUpperCase();
                if (slug === '5M') durationText = '5 Minutes';
                else if (slug === '15M') durationText = '15 Minutes';
                else if (slug === '1H') durationText = 'Hourly';
                else if (slug === '4H') durationText = '4 Hourly';
                else if (slug === '1D') durationText = 'Daily';
            }

            // Fallback duration text from title if tag missing
            if (!durationText) {
                const lowTitle = market.title.toLowerCase();
                if (lowTitle.includes('5 minute')) durationText = '5 Minutes';
                else if (lowTitle.includes('15 minute')) durationText = '15 Minutes';
                else if (lowTitle.includes('hourly')) durationText = 'Hourly';
                else if (lowTitle.includes('daily')) durationText = 'Daily';
            }

            return {
                main: durationText ? `${main} - ${durationText}` : main,
                sub: sub
            };
        }
    }

    return { main: market.title, sub: '' };
}
/**
 * Returns the display labels for a market's outcomes (e.g. YES/NO or UP/DOWN).
 */
export function getMarketOutcomeLabels(market?: Market): { YES: string, NO: string } {
    if (!market) return { YES: 'YES', NO: 'NO' };

    const isDirectional = isRecurringMarket(market) ||
        (market.outcomes?.length === 2 &&
            market.outcomes.some(o => o.name.toLowerCase() === 'up') &&
            market.outcomes.some(o => o.name.toLowerCase() === 'down'));

    if (isDirectional) {
        return { YES: 'UP', NO: 'DOWN' };
    }

    return { YES: 'YES', NO: 'NO' };
}

/**
 * Returns the display label for a specific outcome given a market title.
 * Used when a full market object is not available (e.g. portfolio tables).
 */
export function getOutcomeDisplayLabel(title: string, outcome: string): string {
    if (!title || !outcome) return outcome;

    const lowTitle = title.toLowerCase();
    const isDirectional = /up\s+or\s+down/i.test(lowTitle) ||
        /(\d+\s*min|1\s*day|hourly|\d+\s*hour)/i.test(lowTitle) ||
        /\d{1,2}:\d{2}(?:AM|PM)-\d{1,2}:\d{2}(?:AM|PM)/i.test(lowTitle) ||
        /\d{1,2}(?:AM|PM)\s*ET/i.test(lowTitle);

    if (!isDirectional) return outcome;

    const lowOutcome = outcome.toLowerCase();
    if (lowOutcome === 'yes') return 'UP';
    if (lowOutcome === 'no') return 'DOWN';
    return outcome;
}

