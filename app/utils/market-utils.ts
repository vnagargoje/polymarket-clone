import { Market } from '~/types';

export interface DisplayTitle {
    main: string;
    sub: string;
}

/**
 * Splits a market title into a main title and a subtitle (e.g. for crypto markets)
 * matching Polymarket production UI.
 */
export function getMarketDisplayTitle(market?: Market): DisplayTitle {
    if (!market?.title) return { main: '', sub: '' };

    const isDirectional = market.tags?.some((t: any) => t.slug === 'up-or-down') ||
        market.title.toLowerCase().includes('up or down');

    if (isDirectional) {
        const parts = market.title.split(' - ');
        if (parts.length >= 2) {
            const main = parts[0];
            const sub = parts[1];

            const durationTag = market.tags?.find((t: any) =>
                ['5M', '15M', '1H', '1D'].includes(t.slug.toUpperCase())
            );

            let durationText = '';
            if (durationTag) {
                const slug = durationTag.slug.toUpperCase();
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
