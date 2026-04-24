/**
 * Standalone CLOB order test harness.
 *
 * Uses the official @polymarket/clob-client SDK to reproduce the exact order
 * flow used by the app (L1 EIP-712 sign + L2 HMAC POST /order). If this works,
 * the upstream CLOB + your API creds + funder are all correct, and any error
 * in the app is a payload-shape / rounding bug on our side.
 *
 * ── Setup ─────────────────────────────────────────────────────────────────
 *   npm i --no-save @polymarket/clob-client ethers@5 dotenv
 *
 * ── Env vars (loaded from .env.test if present, else process.env) ─────────
 *   PK                EOA private key (0x-prefixed) — NEVER commit this
 *   CLOB_API_KEY      UUID
 *   CLOB_SECRET       base64 secret
 *   CLOB_PASS_PHRASE  passphrase
 *   FUNDER            proxy address (or EOA if SIG_TYPE=0)
 *   TOKEN_ID          ERC-1155 conditional token id
 *   SIDE              BUY | SELL         (default: BUY)
 *   AMOUNT            USDC for market BUY, shares for SELL / limit
 *   SIG_TYPE          0=EOA, 1=POLY_PROXY, 2=POLY_GNOSIS_SAFE (default: 2)
 *   NEG_RISK          true | false        (default: false)
 *   ORDER_TYPE        FOK | FAK | GTC | GTD (default: FOK — market)
 *   PRICE             required for GTC/GTD (limit orders)
 *   TICK_SIZE         0.1 | 0.01 | 0.001 | 0.0001 (default: resolved by SDK)
 *   DRY_RUN           true  → sign + print payload but DO NOT post
 *   VERBOSE           true  → print every intermediate value
 *
 * ── Usage ─────────────────────────────────────────────────────────────────
 *   node scripts/test-order.mjs                    # post real order
 *   DRY_RUN=true node scripts/test-order.mjs       # sign-only, no network post
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Wallet } from 'ethers';
import {
    ClobClient,
    Chain,
    Side,
    SignatureType,
    OrderType,
} from '@polymarket/clob-client';

// ── Minimal .env loader (no dotenv dep required) ─────────────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
for (const candidate of ['.env.test', '.env']) {
    const p = resolve(__dirname, '..', candidate);
    if (!existsSync(p)) continue;
    const contents = readFileSync(p, 'utf8');
    for (const rawLine of contents.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq < 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        if (!(key in process.env)) process.env[key] = val;
    }
    console.log(`[test-order] loaded env from ${candidate}`);
    break;
}

function must(name) {
    const v = process.env[name];
    if (!v) {
        console.error(`[test-order] missing required env var: ${name}`);
        process.exit(1);
    }
    return v;
}

function bool(name, dflt = false) {
    const v = process.env[name];
    if (v === undefined) return dflt;
    return ['1', 'true', 'yes', 'y'].includes(v.toLowerCase());
}

function prettySigned(signedOrder) {
    // stringify BigInt-ish fields consistently
    return JSON.stringify(
        signedOrder,
        (_, v) => (typeof v === 'bigint' ? v.toString() : v),
        2,
    );
}

function verifyRounding(signedOrder, isMarket, side) {
    // Polymarket requires makerAmount/takerAmount to match ROUNDING_CONFIG.
    // For tick 0.01 (default): size=2dp, amount=4dp. Raw units = value * 1e6.
    // size side must be multiple of 1e4 (2dp); amount side multiple of 1e2 (4dp).
    const maker = BigInt(signedOrder.makerAmount);
    const taker = BigInt(signedOrder.takerAmount);
    const M_2DP = 10_000n; // 6 - 2 decimals
    const M_4DP = 100n;    // 6 - 4 decimals

    const isBuy = side === Side.BUY;
    // Market BUY: maker=2dp (USDC), taker=4dp (shares)
    // Market SELL: maker=2dp (shares), taker=4dp (USDC)
    // Limit BUY: maker=4dp (USDC), taker=2dp (shares)
    // Limit SELL: maker=2dp (shares), taker=4dp (USDC)
    let makerMod, takerMod, desc;
    if (isMarket) {
        makerMod = M_2DP; takerMod = M_4DP;
        desc = `market ${isBuy ? 'BUY' : 'SELL'}: maker=2dp, taker=4dp`;
    } else if (isBuy) {
        makerMod = M_4DP; takerMod = M_2DP;
        desc = `limit BUY: maker=4dp, taker=2dp`;
    } else {
        makerMod = M_2DP; takerMod = M_4DP;
        desc = `limit SELL: maker=2dp, taker=4dp`;
    }

    const problems = [];
    if (maker % makerMod !== 0n) problems.push(`makerAmount ${maker} not aligned to ${desc}`);
    if (taker % takerMod !== 0n) problems.push(`takerAmount ${taker} not aligned to ${desc}`);
    if (problems.length) {
        console.error('[test-order] ❌ rounding check FAILED:');
        for (const p of problems) console.error('  -', p);
        return false;
    }
    console.log(`[test-order] ✅ rounding check passed (${desc})`);
    return true;
}

async function main() {
    const pk = must('PK');
    const apiKey = must('CLOB_API_KEY');
    const secret = must('CLOB_SECRET');
    const passphrase = must('CLOB_PASS_PHRASE');
    const funder = must('FUNDER');
    const tokenID = must('TOKEN_ID');
    const amount = Number(must('AMOUNT'));
    const side = (process.env.SIDE ?? 'BUY').toUpperCase() === 'SELL' ? Side.SELL : Side.BUY;
    const sigTypeRaw = Number(process.env.SIG_TYPE ?? '2');
    const sigType = [SignatureType.EOA, SignatureType.POLY_PROXY, SignatureType.POLY_GNOSIS_SAFE][sigTypeRaw];
    if (sigType === undefined) {
        console.error(`[test-order] invalid SIG_TYPE=${sigTypeRaw} (must be 0|1|2)`);
        process.exit(1);
    }
    const negRisk = bool('NEG_RISK', false);
    const orderTypeStr = (process.env.ORDER_TYPE ?? 'FOK').toUpperCase();
    const isMarket = orderTypeStr === 'FOK' || orderTypeStr === 'FAK';
    const tickSize = process.env.TICK_SIZE; // optional
    const dryRun = bool('DRY_RUN', false);
    const verbose = bool('VERBOSE', false);

    if (amount > 2) {
        console.error(`[test-order] AMOUNT=${amount} exceeds safety cap of $2; refusing to continue.`);
        process.exit(1);
    }

    const host = 'https://clob.polymarket.com';
    const chainId = Chain.POLYGON; // 137
    const wallet = new Wallet(pk);

    console.log('[test-order] ── configuration ───────────────────────');
    console.log('  wallet:    ', await wallet.getAddress());
    console.log('  funder:    ', funder);
    console.log('  sigType:   ', sigTypeRaw);
    console.log('  negRisk:   ', negRisk);
    console.log('  tokenID:   ', tokenID);
    console.log('  side:      ', side);
    console.log('  orderType: ', orderTypeStr, '(isMarket=', isMarket, ')');
    console.log('  amount:    ', amount);
    if (tickSize) console.log('  tickSize:  ', tickSize);
    console.log('  dryRun:    ', dryRun);

    const client = new ClobClient(
        host,
        chainId,
        wallet,
        { key: apiKey, secret, passphrase },
        sigType,
        funder,
    );

    try {
        // Resolve market metadata for visibility
        if (verbose) {
            try {
                const [feeBps, resolvedTick, nr] = await Promise.all([
                    client.getFeeRateBps(tokenID),
                    client.getTickSize(tokenID),
                    client.getNegRisk(tokenID),
                ]);
                console.log('[test-order] market fee rate bps:', feeBps);
                console.log('[test-order] tick size (resolved):', resolvedTick);
                console.log('[test-order] neg risk (resolved): ', nr);
            } catch (e) {
                console.warn('[test-order] could not resolve market metadata:', e?.message ?? e);
            }
        }

        let signedOrder;
        const opts = tickSize ? { tickSize } : undefined;
        if (isMarket) {
            // Market order. For BUY, `amount` is USDC to spend. For SELL, it's shares.
            signedOrder = await client.createMarketOrder(
                { tokenID, side, amount },
                opts,
            );
        } else {
            const price = Number(must('PRICE'));
            signedOrder = await client.createOrder(
                { tokenID, side, price, size: amount },
                opts,
            );
        }

        console.log('[test-order] ── signed order ───────────────────────');
        console.log(prettySigned(signedOrder));

        const rounded = verifyRounding(signedOrder, isMarket, side);
        if (!rounded) {
            console.error('[test-order] refusing to post an order that fails rounding checks');
            process.exit(1);
        }

        if (dryRun) {
            console.log('[test-order] DRY_RUN=true → not posting. Exiting.');
            return;
        }

        const orderType = {
            FOK: OrderType.FOK,
            FAK: OrderType.FAK,
            GTC: OrderType.GTC,
            GTD: OrderType.GTD,
        }[orderTypeStr] ?? OrderType.FOK;

        console.log('[test-order] POST /order …');
        const resp = await client.postOrder(signedOrder, orderType);
        console.log('[test-order] ── response ───────────────────────────');
        console.log(JSON.stringify(resp, null, 2));
        if (resp && resp.success === false) {
            console.error('[test-order] ❌ CLOB rejected the order');
            process.exit(1);
        }
        console.log('[test-order] ✅ done');
    } catch (err) {
        console.error('[test-order] ERROR:', err?.message ?? err);
        if (err?.response?.data) {
            console.error('[test-order] upstream body:', JSON.stringify(err.response.data, null, 2));
        }
        process.exit(1);
    }
}

main();
