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

// ─── POLY_1271 (ERC-7739) Signing for Deposit Wallet ─────────────────────────
//
// Polymarket's deposit wallet flow uses a simplified ERC-7739 variant.
// The signer signs a TypedDataSign struct under the CTF Exchange V2 domain.
// The wallet domain fields go inside TypedDataSign (not as the outer domain).
//
// Signature wire format:
//   innerSig (65 bytes) || appDomainSep (32 bytes) || contentsHash (32 bytes)
//   || ORDER_TYPE_STRING (UTF-8 bytes) || len (2-byte big-endian uint16)
//
// Reference: @polymarket/clob-client-v2 src/order-utils/exchangeOrderBuilderV2.ts

const _POLY1271_ORDER_TYPE_STRING =
    'Order(uint256 salt,address maker,address signer,uint256 tokenId,uint256 makerAmount,uint256 takerAmount,uint8 side,uint8 signatureType,uint256 timestamp,bytes32 metadata,bytes32 builder)';

const _POLY1271_ORDER_TYPE_HASH = keccak256(toHex(_POLY1271_ORDER_TYPE_STRING));

// keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")
const _POLY1271_DOMAIN_TYPE_HASH = keccak256(
    toHex('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'),
);
const _CTF_NAME_HASH = keccak256(toHex('Polymarket CTF Exchange'));
const _CTF_VERSION_HASH = keccak256(toHex('2'));

/**
 * EIP-712 types used for POLY_1271 order signing.
 * The outer signing domain is the CTF Exchange V2 domain.
 * The TypedDataSign message embeds the Order plus the deposit wallet domain fields.
 */
export const POLY1271_TYPED_DATA_SIGN_TYPES = {
    TypedDataSign: [
        { name: 'contents', type: 'Order' },
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
        { name: 'salt', type: 'bytes32' },
    ],
    Order: ORDER_TYPES.Order,
} as const;

export const POLY1271_AUTH_SIGN_TYPES = {
    TypedDataSign: [
        { name: 'contents', type: 'ClobAuth' },
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
        { name: 'salt', type: 'bytes32' },
    ],
    ClobAuth: [
        { name: 'address', type: 'address' },
        { name: 'timestamp', type: 'string' },
        { name: 'nonce', type: 'uint256' },
        { name: 'message', type: 'string' },
    ],
} as const;

/**
 * Assemble the final POLY_1271 signature from the inner EIP-712 signature.
 *
 * Call `signTypedDataAsync` with POLY1271_TYPED_DATA_SIGN_TYPES and the
 * CTF Exchange V2 domain first, then pass the result here.
 */
export function buildPoly1271Signature(
    innerSig: `0x${string}`,
    exchangeAddress: Address,
    orderStruct: {
        salt: bigint;
        maker: Address;
        signer: Address;
        tokenId: bigint;
        makerAmount: bigint;
        takerAmount: bigint;
        side: number;
        signatureType: number;
        timestamp: bigint;
        metadata: `0x${string}`;
        builder: `0x${string}`;
    },
): `0x${string}` {
    // App domain separator = keccak256(abi.encode(domainTypeHash, nameHash, versionHash, chainId, exchange))
    const appDomainSep = keccak256(
        encodeAbiParameters(
            [
                { type: 'bytes32' },
                { type: 'bytes32' },
                { type: 'bytes32' },
                { type: 'uint256' },
                { type: 'address' },
            ],
            [_POLY1271_DOMAIN_TYPE_HASH, _CTF_NAME_HASH, _CTF_VERSION_HASH, 137n, exchangeAddress],
        ),
    );

    // Contents hash = hashStruct(Order) = keccak256(abi.encode(ORDER_TYPE_HASH, ...fields))
    const contentsHash = keccak256(
        encodeAbiParameters(
            [
                { type: 'bytes32' },
                { type: 'uint256' },
                { type: 'address' },
                { type: 'address' },
                { type: 'uint256' },
                { type: 'uint256' },
                { type: 'uint256' },
                { type: 'uint8' },
                { type: 'uint8' },
                { type: 'uint256' },
                { type: 'bytes32' },
                { type: 'bytes32' },
            ],
            [
                _POLY1271_ORDER_TYPE_HASH,
                orderStruct.salt,
                orderStruct.maker,
                orderStruct.signer,
                orderStruct.tokenId,
                orderStruct.makerAmount,
                orderStruct.takerAmount,
                orderStruct.side,
                orderStruct.signatureType,
                orderStruct.timestamp,
                orderStruct.metadata,
                orderStruct.builder,
            ],
        ),
    );

    const typeStringHex = toHex(_POLY1271_ORDER_TYPE_STRING).slice(2); // strip '0x'
    const lenHex = _POLY1271_ORDER_TYPE_STRING.length.toString(16).padStart(4, '0');

    return `0x${innerSig.slice(2)}${appDomainSep.slice(2)}${contentsHash.slice(2)}${typeStringHex}${lenHex}` as `0x${string}`;
}

const _POLY1271_AUTH_TYPE_STRING =
    'ClobAuth(address address,string timestamp,uint256 nonce,string message)';
const _POLY1271_AUTH_TYPE_HASH = keccak256(toHex(_POLY1271_AUTH_TYPE_STRING));

export function buildPoly1271AuthSignature(
    innerSig: `0x${string}`,
    proxyAddress: Address,
    authStruct: {
        address: Address;
        timestamp: string;
        nonce: bigint;
        message: string;
    },
): `0x${string}` {
    const appDomainSep = keccak256(
        encodeAbiParameters(
            [
                { type: 'bytes32' },
                { type: 'bytes32' },
                { type: 'bytes32' },
                { type: 'uint256' },
                { type: 'address' },
            ],
            [_POLY1271_DOMAIN_TYPE_HASH, _CTF_NAME_HASH, _CTF_VERSION_HASH, 137n, CTF_EXCHANGE], // ClobAuth uses Exchange domain
        ),
    );

    const contentsHash = keccak256(
        encodeAbiParameters(
            [
                { type: 'bytes32' },
                { type: 'address' },
                { type: 'bytes32' },
                { type: 'uint256' },
                { type: 'bytes32' },
            ],
            [
                _POLY1271_AUTH_TYPE_HASH,
                authStruct.address,
                keccak256(toHex(authStruct.timestamp)),
                authStruct.nonce,
                keccak256(toHex(authStruct.message)),
            ],
        ),
    );

    const typeStringHex = toHex(_POLY1271_AUTH_TYPE_STRING).slice(2);
    const lenHex = _POLY1271_AUTH_TYPE_STRING.length.toString(16).padStart(4, '0');

    return `0x${innerSig.slice(2)}${appDomainSep.slice(2)}${contentsHash.slice(2)}${typeStringHex}${lenHex}` as `0x${string}`;
}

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
    signatureType: number; // 0 = EOA, 2 = POLY_GNOSIS_SAFE, 3 = POLY_1271 (deposit wallet)
    timestamp: string; // ms epoch — v2 only
    expiration: string; // unix seconds, "0" = no expiration
    metadata: string; // bytes32 hex, default zero
    builder: string; // bytes32 hex (builder code), default zero
}

export interface SignedOrder {
    order: OrderPayload;
    signature: string;
    owner: string; // Ethereum address of API key owner (EOA)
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
