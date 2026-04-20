/**
 * EIP-712 order signing and HMAC authentication for Polymarket CLOB.
 * 
 * This module provides the low-level primitives for:
 *  1. Signing order structs (EIP-712) using the user's browser wallet via wagmi.
 *  2. Computing HMAC-SHA256 L2 auth headers for authenticated CLOB API requests.
 */

import { type Address, encodePacked, keccak256, toHex, pad, parseUnits, encodeAbiParameters, parseAbiParameters } from 'viem';

// ─── Contract Addresses (Polygon Mainnet) ───────────────────────────────────
export const CTF_EXCHANGE = '0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E' as Address;
export const NEG_RISK_CTF_EXCHANGE = '0xC5d563A36AE78145C45a50134d48A1215220f80a' as Address;
export const USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Address;
export const CTF = '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045' as Address;

// ─── CLOB Order EIP-712 Types ────────────────────────────────────────────────
export const ORDER_DOMAIN = {
    name: 'Polymarket CTF Exchange',
    version: '1',
    chainId: 137,
    verifyingContract: CTF_EXCHANGE,
} as const;

export const NEG_RISK_ORDER_DOMAIN = {
    name: 'Polymarket CTF Exchange',
    version: '1',
    chainId: 137,
    verifyingContract: NEG_RISK_CTF_EXCHANGE,
} as const;

export const ORDER_TYPES = {
    Order: [
        { name: 'salt', type: 'uint256' },
        { name: 'maker', type: 'address' },
        { name: 'signer', type: 'address' },
        { name: 'taker', type: 'address' },
        { name: 'tokenId', type: 'uint256' },
        { name: 'makerAmount', type: 'uint256' },
        { name: 'takerAmount', type: 'uint256' },
        { name: 'expiration', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'feeRateBps', type: 'uint256' },
        { name: 'side', type: 'uint8' },
        { name: 'signatureType', type: 'uint8' },
    ],
} as const;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface OrderPayload {
    salt: bigint;
    maker: Address;
    signer: Address;
    taker: Address;
    tokenId: string;
    makerAmount: bigint;
    takerAmount: bigint;
    expiration: bigint;
    nonce: bigint;
    feeRateBps: bigint;
    side: number; // 0 = BUY, 1 = SELL
    signatureType: number; // 0 = EOA, 1 = POLY_PROXY, 2 = GNOSIS_SAFE
}

export interface SignedOrder {
    order: OrderPayload;
    signature: string;
    owner: string; // funder address
    orderType: string; // GTC, GTD, FOK, FAK
}

// ─── HMAC L2 Auth ────────────────────────────────────────────────────────────

/**
 * Build L2 authentication headers for CLOB API requests.
 * Uses HMAC-SHA256 per Polymarket's spec.
 */
export async function buildL2Headers(
    apiKey: string,
    secret: string,
    passphrase: string,
    timestamp: string,
    method: string,
    path: string,
    body: string = '',
): Promise<Record<string, string>> {
    const message = timestamp + method.toUpperCase() + path + body;

    // HMAC-SHA256 using Web Crypto API (works in both browser and Node)
    const encoder = new TextEncoder();
    const keyData = Uint8Array.from(atob(secret), c => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
    const signature = btoa(String.fromCharCode(...new Uint8Array(sig)));

    return {
        'POLY_ADDRESS': '', // Will be filled by the caller with the user's address
        'POLY_SIGNATURE': signature,
        'POLY_TIMESTAMP': timestamp,
        'POLY_API_KEY': apiKey,
        'POLY_PASSPHRASE': passphrase,
    };
}

// ─── Order Construction Helpers ──────────────────────────────────────────────

/**
 * Generate a random salt for order uniqueness.
 */
export function generateSalt(): bigint {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return BigInt('0x' + Array.from(array).map(b => b.toString(16).padStart(2, '0')).join(''));
}

/**
 * Compute maker/taker amounts for a BUY order.
 * BUY side = 0: makerAmount = total USDC spent (size * price), takerAmount = size (shares)
 */
export function computeBuyAmounts(
    size: number,
    price: number,
): { makerAmount: bigint; takerAmount: bigint } {
    // USDC has 6 decimals, outcome tokens have 6 decimals
    const rawMaker = Math.round(size * price * 1e6);
    const rawTaker = Math.round(size * 1e6);
    return {
        makerAmount: BigInt(rawMaker),
        takerAmount: BigInt(rawTaker),
    };
}

/**
 * Compute maker/taker amounts for a SELL order.
 * SELL side = 1: makerAmount = size (shares), takerAmount = total USDC received (size * price)
 */
export function computeSellAmounts(
    size: number,
    price: number,
): { makerAmount: bigint; takerAmount: bigint } {
    const rawMaker = Math.round(size * 1e6);
    const rawTaker = Math.round(size * price * 1e6);
    return {
        makerAmount: BigInt(rawMaker),
        takerAmount: BigInt(rawTaker),
    };
}
