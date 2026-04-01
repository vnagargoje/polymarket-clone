import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

export function formatNumber(num: number): string {
    if (num >= 1000000000) {
        return (num / 1000000000).toFixed(2).replace(/\.00$/, '').replace(/(\.[0-9])0$/, '$1') + 'B';
    }
    if (num >= 1000000) {
        return (num / 1000000).toFixed(2).replace(/\.00$/, '').replace(/(\.[0-9])0$/, '$1') + 'M';
    }
    if (num >= 1000) {
        return (num / 1000).toFixed(2).replace(/\.00$/, '').replace(/(\.[0-9])0$/, '$1') + 'K';
    }
    return num.toLocaleString();
}

export function formatDate(dateString: string, includeYear = false): string {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    
    const options: Intl.DateTimeFormatOptions = {
        month: 'short',
        day: 'numeric',
        year: includeYear ? 'numeric' : undefined,
    };
    
    return new Intl.DateTimeFormat('en-US', options).format(date).toUpperCase();
}

/**
 * Truncates a string in the middle (e.g. 0x123...4567)
 */
export function truncateMiddle(text: string, startChars: number = 7, endChars: number = 5): string {
    if (!text || text.length <= (startChars + endChars + 3)) return text;
    return `${text.slice(0, startChars)}...${text.slice(-endChars)}`;
}
