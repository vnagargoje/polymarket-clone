/**
 * EIP-712 order signing and HMAC authentication for Polymarket CLOB.
 * 
 * This module provides the low-level primitives for:
 *  1. Signing order structs (EIP-712) using the user's browser wallet via wagmi.
 *  2. Computing HMAC-SHA256 L2 auth headers for authenticated CLOB API requests.
 */

import { type Address, encodePacked, keccak256, toHex, pad, parseUnits, encodeAbiParameters, parseAbiParameters } from 'viem';

// ─── Contract Addresses (Polygon Mainnet) ───────────────────────────────────
// CTF Exchange v2 — Polymarket cut over from v1 around 2026-04-27. v1 orders
// are now rejected with `order_version_mismatch`. Addresses sourced from
// `Polymarket/clob-client-v2` `src/config.ts` (MATIC_CONTRACTS).
export const CTF_EXCHANGE = '0xE111180000d2663C0091e4f400237545B87B996B' as Address;
export const NEG_RISK_CTF_EXCHANGE = '0xe2222d279d744050d28e00520010520000310F59' as Address;
// USDC.e (bridged) — legacy collateral used by v1 exchange. Kept for legacy
// claim/withdraw paths that still reference v1-era positions.
export const USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Address;
// pUSD ("Polymarket USD") — V2 collateral token. Verified on-chain via
// ExchangeV2.getCollateral() and confirmed by symbol=`pUSD`. V2 abandoned
// USDC.e; orders, balances, and approvals on V2 exchanges all use pUSD.
export const PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as Address;
// V2 collateral alias — use this everywhere the order flow needs the active
// collateral so swapping back/forth in future migrations is one symbol.
export const COLLATERAL_V2 = PUSD;
export const CTF = '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045' as Address;

export const BYTES32_ZERO =
    '0x0000000000000000000000000000000000000000000000000000000000000000' as const;

// ─── CLOB Order EIP-712 Types (v2) ───────────────────────────────────────────
// Ref: `Polymarket/clob-client-v2` `src/order-utils/model/ctfExchangeV2TypedData.ts`
export const ORDER_DOMAIN = {
    name: 'Polymarket CTF Exchange',
    version: '2',
    chainId: 137,
    verifyingContract: CTF_EXCHANGE,
} as const;

export const NEG_RISK_ORDER_DOMAIN = {
    name: 'Polymarket CTF Exchange',
    version: '2',
    chainId: 137,
    verifyingContract: NEG_RISK_CTF_EXCHANGE,
} as const;

export const ORDER_TYPES = {
    Order: [
        { name: 'salt', type: 'uint256' },
        { name: 'maker', type: 'address' },
        { name: 'signer', type: 'address' },
        { name: 'tokenId', type: 'uint256' },
        { name: 'makerAmount', type: 'uint256' },
        { name: 'takerAmount', type: 'uint256' },
        { name: 'side', type: 'uint8' },
        { name: 'signatureType', type: 'uint8' },
        { name: 'timestamp', type: 'uint256' },
        { name: 'metadata', type: 'bytes32' },
        { name: 'builder', type: 'bytes32' },
    ],
} as const;

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * v2 wire payload sent to POST /order. Note that taker + expiration are
 * carried over from v1 for compat (per `orderToJsonV2` in clob-client-v2)
 * but they are NOT part of the EIP-712 signed message.
 */
export interface OrderPayload {
    salt: string;
    maker: Address;
    signer: Address;
    taker: Address;
    tokenId: string;
    makerAmount: string;
    takerAmount: string;
    side: 'BUY' | 'SELL'; // CLOB REST expects string; EIP-712 uses 0/1 internally
    signatureType: number; // 0 = EOA, 1 = POLY_PROXY, 2 = GNOSIS_SAFE, 3 = POLY_1271
    timestamp: string; // ms epoch — v2 only
    expiration: string; // unix seconds, "0" = no expiration
    metadata: string; // bytes32 hex, default zero
    builder: string; // bytes32 hex (builder code), default zero
}

export interface SignedOrder {
    order: OrderPayload;
    signature: string;
    owner: string; // API key UUID (NOT funder address)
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
 *
 * IMPORTANT: Polymarket's CLOB serializes the salt as a JSON `number` (not a
 * string), so it MUST fit inside `Number.MAX_SAFE_INTEGER` or JSON will turn
 * it into scientific notation and the server-side signature hash will mismatch
 * (returning "Invalid order payload").
 *
 * Matches the official @polymarket/clob-client `generateOrderSalt` behaviour:
 *   Math.round(Math.random() * Number.MAX_SAFE_INTEGER)
 */
export function generateSalt(): bigint {
    const array = new Uint32Array(2);
    crypto.getRandomValues(array);
    // Combine two 32-bit ints to a 53-bit safe integer.
    const high = array[0] & 0x1fffff; // 21 bits
    const low = array[1]; // 32 bits
    const safe = high * 0x1_0000_0000 + low; // <= 2^53 - 1
    return BigInt(safe);
}

/**
 * Polymarket CLOB rounding rules (per @polymarket/clob-client ROUNDING_CONFIG).
 * Indexed by tick size. `size` is decimals for the "size" side (shares for SELL,
 * USDC amount for market BUY), `amount` is decimals for the USDC/derived side.
 */
const ROUNDING_CONFIG: Record<string, { size: number; amount: number }> = {
    '0.1':    { size: 2, amount: 3 },
    '0.01':   { size: 2, amount: 4 },
    '0.001':  { size: 2, amount: 5 },
    '0.0001': { size: 2, amount: 6 },
};

const DEFAULT_ROUNDING = ROUNDING_CONFIG['0.01']; // most markets use 0.01 tick

function roundDown(value: number, decimals: number): number {
    const f = 10 ** decimals;
    return Math.floor(value * f) / f;
}

function roundUp(value: number, decimals: number): number {
    const f = 10 ** decimals;
    return Math.ceil(value * f) / f;
}

function toRawUnits(value: number): bigint {
    // USDC + outcome tokens both have 6 decimals. Round to avoid fp drift.
    return BigInt(Math.round(value * 1e6));
}

/**
 * Compute maker/taker amounts for a BUY order.
 * LIMIT BUY: maker = size*price (USDC, `amount` dp), taker = size (shares, `size` dp)
 * MARKET BUY: maker = size*price (USDC, `size` dp), taker = size (shares, `amount` dp)
 * `size` here is the share count (for limit) or derived shares (marketAmount/price) for market.
 */
export function computeBuyAmounts(
    size: number,
    price: number,
    opts: { isMarket?: boolean; tickSize?: string } = {},
): { makerAmount: bigint; takerAmount: bigint } {
    const cfg = (opts.tickSize && ROUNDING_CONFIG[opts.tickSize]) || DEFAULT_ROUNDING;
    const usdc = size * price;
    if (opts.isMarket) {
        // Market BUY: maker (USDC spent) -> 2 dp, taker (shares received) -> `amount` dp
        const makerUsdc = roundDown(usdc, cfg.size);
        const takerShares = roundDown(makerUsdc / price, cfg.amount);
        return {
            makerAmount: toRawUnits(makerUsdc),
            takerAmount: toRawUnits(takerShares),
        };
    }
    // Limit BUY: maker (USDC) -> `amount` dp, taker (shares) -> `size` dp
    return {
        makerAmount: toRawUnits(roundDown(usdc, cfg.amount)),
        takerAmount: toRawUnits(roundDown(size, cfg.size)),
    };
}

/**
 * Compute maker/taker amounts for a SELL order.
 * LIMIT SELL: maker = size (shares, `size` dp), taker = size*price (USDC, `amount` dp)
 * MARKET SELL: maker = size (shares, `size` dp), taker = size*price (USDC, `amount` dp)
 */
export function computeSellAmounts(
    size: number,
    price: number,
    opts: { isMarket?: boolean; tickSize?: string } = {},
): { makerAmount: bigint; takerAmount: bigint } {
    const cfg = (opts.tickSize && ROUNDING_CONFIG[opts.tickSize]) || DEFAULT_ROUNDING;
    const makerShares = roundDown(size, cfg.size);
    // Round USDC up for SELL so fills at the limit price don't undershoot on the taker side.
    const takerUsdc = roundUp(makerShares * price, cfg.amount);
    return {
        makerAmount: toRawUnits(makerShares),
        takerAmount: toRawUnits(takerUsdc),
    };
}

export function serializeOrderPayload(order: {
    salt: bigint;
    maker: Address;
    signer: Address;
    taker: Address;
    tokenId: bigint | string;
    makerAmount: bigint;
    takerAmount: bigint;
    side: number;
    signatureType: number;
    timestamp: bigint;
    expiration: bigint;
    metadata: string;
    builder: string;
}): OrderPayload {
    return {
        salt: order.salt.toString(),
        maker: order.maker,
        signer: order.signer,
        taker: order.taker,
        tokenId: order.tokenId.toString(),
        makerAmount: order.makerAmount.toString(),
        takerAmount: order.takerAmount.toString(),
        side: order.side === 0 ? 'BUY' : 'SELL',
        signatureType: order.signatureType,
        timestamp: order.timestamp.toString(),
        expiration: order.expiration.toString(),
        metadata: order.metadata,
        builder: order.builder,
    };
}
