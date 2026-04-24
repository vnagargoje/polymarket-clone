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
        timeZone: 'America/New_York',
        month: 'short',
        day: 'numeric',
        year: includeYear ? 'numeric' : undefined,
    };

    return new Intl.DateTimeFormat('en-US', options).format(date).toUpperCase();
}

/** Format a Date in Eastern Time. Supports common display patterns. */
export function formatET(date: Date | number, pattern: 'time' | 'time24' | 'date' | 'datetime' | 'datetime24' | 'weekday' | 'month' | 'timeShort'): string {
    const d = typeof date === 'number' ? new Date(date) : date;
    const tz = 'America/New_York';
    switch (pattern) {
        case 'time': // "6:35 AM"
            return d.toLocaleString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
        case 'timeShort': // "6 AM"
            return d.toLocaleString('en-US', { timeZone: tz, hour: 'numeric', hour12: true });
        case 'time24': // "18:35"
            return d.toLocaleString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
        case 'date': // "Apr 17"
            return d.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric' });
        case 'datetime': // "Apr 17, 6:35 AM"
            return d.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
        case 'datetime24': // "Apr 17, 18:35"
            return d.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
        case 'weekday': // "Thu"
            return d.toLocaleString('en-US', { timeZone: tz, weekday: 'short' });
        case 'month': // "Apr"
            return d.toLocaleString('en-US', { timeZone: tz, month: 'short' });
    }
}

export function formatCurrency(num: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(num);
}

export function formatPercent(num: number): string {
    const prefix = num >= 0 ? '+' : '';
    return `${prefix}${num.toFixed(2)}%`;
}

/**
 * Formats a price (0-1) into cents (0-100).
 * For recurring markets, rounds to nearest whole cent.
 * For normal markets, shows 1 decimal if not a round number.
 */
export function formatCent(price: number, isRecurring: boolean = false): string {
    const cents = price * 100;
    if (isRecurring) {
        return Math.round(cents).toString();
    }
    return Number.isInteger(cents) ? cents.toString() : cents.toFixed(1);
}

/**
 * Rounds a pair of prices (0-1) to whole cents and ensures they sum to 100.
 * Used for recurring markets (Up/Down).
 */
export function getRoundedPair(priceA: number, priceB: number): [string, string] {
    const centsA = Math.round(priceA * 100);
    const centsB = Math.round(priceB * 100);
    return [centsA.toString(), centsB.toString()];
}

/**
 * Truncates a string in the middle (e.g. 0x123...4567)
 */
export function truncateMiddle(text: string, startChars: number = 7, endChars: number = 5): string {
    if (!text || text.length <= (startChars + endChars + 3)) return text;
    return `${text.slice(0, startChars)}...${text.slice(-endChars)}`;
}

const CLOB_API_BASE = 'https://clob.polymarket.com';

export async function getPublicProfile(address: string) {
    try {
        const response = await fetch(`${CLOB_API_BASE}/public-profile?address=${address}`);
        if (!response.ok) return null;
        return await response.json();
    } catch (e) {
        return null;
    }
}

export async function getPositions(address: string) {
    try {
        const response = await fetch(`${CLOB_API_BASE}/positions?user=${address}`);
        if (!response.ok) return [];
        return await response.json();
    } catch (e) {
        return [];
    }
}

export async function getClosedPositions(address: string) {
    try {
        const response = await fetch(`${CLOB_API_BASE}/closed-positions?user=${address}`);
        if (!response.ok) return [];
        return await response.json();
    } catch (e) {
        return [];
    }
}
