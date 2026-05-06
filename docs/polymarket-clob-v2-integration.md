# Polymarket CLOB V2 — Technical Integration Documentation

> **Status:** ✅ Live & Working on Polygon Mainnet  
> **Last Updated:** April 2026  
> **Author:** Engineering Team

---

## Table of Contents

1. [System Architecture Overview](#1-system-architecture-overview)
2. [Smart Contract Addresses](#2-smart-contract-addresses)
3. [Collateral Flow — USDC.e → pUSD](#3-collateral-flow--usdce--pusd)
4. [EIP-712 Order Signing — V1 vs V2](#4-eip-712-order-signing--v1-vs-v2)
5. [JSON Payload Specification](#5-json-payload-specification)
6. [Complete Trade Flow (Step by Step)](#6-complete-trade-flow-step-by-step)
7. [Key Files in Codebase](#7-key-files-in-codebase)
8. [Critical Discoveries & Gotchas](#8-critical-discoveries--gotchas)
9. [Error Reference](#9-error-reference)
10. [Summary for Non-Technical Stakeholders](#10-summary-for-non-technical-stakeholders)

---

## 1. System Architecture Overview

```
┌─────────────────────────────────┐
│      User's Browser             │
│  MetaMask / Rabby Wallet        │
└────────────────┬────────────────┘
                 │  EIP-712 Signature
                 ▼
┌─────────────────────────────────┐
│   Our App  (localhost:8800)     │
│   Next.js + Viem + Wagmi        │
│                                 │
│  ┌───────────────────────────┐  │
│  │   use-trading.ts          │  │  ← Main trading hook
│  │   signing.ts              │  │  ← EIP-712 logic
│  │   /api/trade/route.ts     │  │  ← API proxy
│  └───────────────────────────┘  │
└────────────────┬────────────────┘
                 │  Signed Order (JSON)
                 ▼
┌─────────────────────────────────┐
│   Polymarket CLOB API           │
│   https://clob.polymarket.com   │
│                                 │
│   - Validates EIP-712 signature │
│   - Checks indexed balance      │
│   - Matches orders off-chain    │
└────────────────┬────────────────┘
                 │  Matched Trade
                 ▼
┌─────────────────────────────────┐
│   Polygon Blockchain            │
│   CTF Exchange V2 Contract      │
│   0xE111180000d2663C0091e4f4... │
│                                 │
│   - On-chain settlement         │
│   - Transfers pUSD & tokens     │
└─────────────────────────────────┘
```

---

## 2. Smart Contract Addresses

| Contract | Address | Network |
|---|---|---|
| **CTF Exchange V2** | `0xE111180000d2663C0091e4f400237545B87B996B` | Polygon |
| **NegRisk CTF Exchange V2** | `0xe2222d279d744050d28e00520010520000310F59` | Polygon |
| **pUSD (Collateral Token)** | `0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB` | Polygon |
| **USDC.e (Bridged USDC)** | `0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174` | Polygon |
| **CollateralOnramp** | `0x93070a847efEf7F70739046A929D47a521F5B8ee` | Polygon |
| **Conditional Tokens (CTF)** | `0x4D97DCd97eC945f40cF65F87097ACe5EA0476045` | Polygon |

---

## 3. Collateral Flow — USDC.e → pUSD

### Why pUSD?

Polymarket V2 does **not** accept regular USDC or USDC.e directly for trading. It requires its own wrapped collateral token called **pUSD**. This is a 1:1 wrapper over USDC.e, created by locking USDC.e in the `CollateralOnramp` contract.

### Conversion Flow

```
User Wallet
│
│  USDC.e balance: $10.00
│
├─ Step 1: Approve USDC.e → CollateralOnramp (one-time)
│         ERC20.approve(COLLATERAL_ONRAMP, MaxUint256)
│
├─ Step 2: Call wrap()
│         CollateralOnramp.wrap(
│           USDC_E,        // address of USDC.e token
│           maker,         // recipient of pUSD (your wallet)
│           amount         // amount in 6-decimal units (e.g. 1000000 = $1)
│         )
│
└─ Result: pUSD balance increases by $1.00
           USDC.e balance decreases by $1.00
```

### ⚠️ Critical Discovery: The CLOB Off-Chain Indexer

> **This is the most important thing to understand about the balance system.**

The Polymarket CLOB backend does **NOT** check your raw ERC20 pUSD balance on-chain in real time. Instead, it maintains its own **off-chain indexed ledger** that tracks balances based on on-chain events it has processed.

**Consequence:** Even if you have $5 pUSD sitting in your wallet, if the CLOB indexer hasn't seen a **recent wrap event** for your address, it will say `"not enough balance / allowance"`.

**Solution:** We **always wrap exactly `makerAmount` USDC.e → pUSD** before every BUY trade. This fresh wrap event triggers the CLOB indexer to update your available balance, guaranteeing the trade goes through.

```
Every BUY Order:
  Always wrap → Always fresh index → Always accepted ✅
```

---

## 4. EIP-712 Order Signing — V1 vs V2

### What is EIP-712?

EIP-712 is an Ethereum standard for signing structured data (not just raw bytes). It makes wallet popups human-readable and prevents replay attacks. The exchange smart contract verifies this signature on-chain.

### V1 vs V2 Order Struct

| Field | Type | V1 | V2 | Notes |
|---|---|---|---|---|
| `salt` | uint256 | ✅ | ✅ | Random number for uniqueness |
| `maker` | address | ✅ | ✅ | Who is placing the order |
| `signer` | address | ✅ | ✅ | Who signs (same as maker for EOA) |
| `taker` | address | ✅ | ❌ **REMOVED** | No longer in signature |
| `tokenId` | uint256 | ✅ | ✅ | The outcome token ID |
| `makerAmount` | uint256 | ✅ | ✅ | pUSD amount (6 decimals) |
| `takerAmount` | uint256 | ✅ | ✅ | Outcome tokens amount |
| `expiration` | uint256 | ✅ | ❌ **REMOVED** | No longer in signature |
| `nonce` | uint256 | ✅ | ❌ **REMOVED** | No longer in signature |
| `feeRateBps` | uint256 | ✅ | ❌ **REMOVED** | No longer in signature |
| `side` | uint8 | ✅ | ✅ | 0=BUY, 1=SELL |
| `signatureType` | uint8 | ✅ | ✅ | 0=EOA, 1=POLY_PROXY, 2=GNOSIS |
| `timestamp` | uint256 | ❌ | ✅ **NEW** | Unix timestamp in **milliseconds** |
| `metadata` | bytes32 | ❌ | ✅ **NEW** | NegRisk condition ID, else zero |
| `builder` | bytes32 | ❌ | ✅ **NEW** | Builder fee code, else zero |

### EIP-712 Domain

```typescript
// V1 Domain
{
  name: "Polymarket CTF Exchange",
  version: "1",
  chainId: 137,
  verifyingContract: "0x4bFb41d5..." // Old exchange
}

// V2 Domain (what we use)
{
  name: "Polymarket CTF Exchange",   // Same name!
  version: "2",                       // Version bumped to "2"
  chainId: 137,
  verifyingContract: "0xE111180000d2663C0091e4f400237545B87B996B"
}
```

### Signature Types

| Value | Name | Used When |
|---|---|---|
| `0` | `EOA` | Regular MetaMask / hardware wallet |
| `1` | `POLY_PROXY` | Polymarket proxy contract (email login) |
| `2` | `POLY_GNOSIS_SAFE` | Gnosis Safe multisig |

> For `signatureType 1` or `2`, the `maker` must be the proxy contract address, not the signer's wallet address.

---

## 5. JSON Payload Specification

The final JSON posted to `POST /order` on the CLOB API must follow **exact field types**. Wrong types result in `"Invalid order payload"`.

```json
{
  "order": {
    "salt": 7811311433085747,
    "maker": "0x4E3EBC6ac7957c71D09E1888A6Da9D434343Da26",
    "signer": "0x4E3EBC6ac7957c71D09E1888A6Da9D434343Da26",
    "taker": "0x0000000000000000000000000000000000000000",
    "tokenId": "15945969983939903103098047366105883228569747305248707465714907613200527639779",
    "makerAmount": "1000000",
    "takerAmount": "1010100",
    "side": "BUY",
    "signatureType": 0,
    "timestamp": "1777554891225",
    "expiration": "0",
    "metadata": "0x0000000000000000000000000000000000000000000000000000000000000000",
    "builder": "0x0000000000000000000000000000000000000000000000000000000000000000",
    "signature": "0x554a837f7db23c39f6..."
  },
  "owner": "e9633934-7580-6df8-a83b-16909bbf233f",
  "orderType": "FOK",
  "deferExec": false,
  "postOnly": false
}
```

### Field Type Rules (Critical!)

| Field | JSON Type | Value |
|---|---|---|
| `salt` | **Number (integer)** | `parseInt(bigint, 10)` — NOT a string |
| `maker` | String | Checksummed address |
| `signer` | String | Checksummed address |
| `taker` | String | Always zero address `0x000...000` in V2 |
| `tokenId` | String | Large uint256 as string |
| `makerAmount` | String | pUSD in 6-decimal units (e.g. `"1000000"` = $1) |
| `takerAmount` | String | Outcome tokens in 6-decimal units |
| `side` | String | `"BUY"` or `"SELL"` — NOT `0` or `1` |
| `signatureType` | Number | `0`, `1`, or `2` |
| `timestamp` | String | Current time in **milliseconds** |
| `expiration` | String | `"0"` for no expiration |
| `metadata` | String | 66-char bytes32 hex |
| `builder` | String | 66-char bytes32 hex |
| `signature` | String | EIP-712 signature hex |

### Order Types

| `orderType` | Meaning |
|---|---|
| `"GTC"` | Good Till Cancelled — stays in order book |
| `"FOK"` | Fill Or Kill — must fill immediately or cancel |
| `"GTD"` | Good Till Date — expires at given timestamp |
| `"FAK"` | Fill And Kill — fill as much as possible |

---

## 6. Complete Trade Flow (Step by Step)

```
User clicks "Buy $1 on Bitcoin UP"
            │
            ▼
┌─── PRE-TRADE COLLATERAL SETUP ────────────────────────────────────┐
│                                                                    │
│  1. Read USDC.e balance of user wallet                            │
│     → Must be ≥ makerAmount ($1.00)                               │
│     → Throws error if insufficient                                │
│                                                                    │
│  2. Check USDC.e allowance for CollateralOnramp                   │
│     → If < makerAmount: call approve(COLLATERAL_ONRAMP, MaxUint) │
│     → Wait for tx confirmation on Polygon                         │
│                                                                    │
│  3. Call CollateralOnramp.wrap(USDC_E, maker, makerAmount)        │
│     → Converts $1 USDC.e → $1 pUSD                               │
│     → Wait for tx confirmation on Polygon (~2-5 seconds)          │
│     → This triggers the CLOB indexer!                             │
│                                                                    │
│  4. Check pUSD allowance for V2 Exchange contract                 │
│     → If < makerAmount: call approve(CTF_EXCHANGE_V2, MaxUint)   │
│     → Wait for tx confirmation                                    │
│                                                                    │
│  5. Wait 4 seconds for CLOB indexer to process wrap event         │
│                                                                    │
└───────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─── ORDER SIGNING ─────────────────────────────────────────────────┐
│                                                                    │
│  6. Build orderStruct:                                             │
│     {                                                              │
│       salt: generateSalt(),          // random bigint             │
│       maker: funderAddress,          // wallet or proxy           │
│       signer: walletAddress,         // always the EOA            │
│       tokenId: BigInt(tokenId),      // outcome token ID          │
│       makerAmount: computedAmount,   // pUSD amount               │
│       takerAmount: computedAmount,   // outcome tokens            │
│       side: 0 (BUY) or 1 (SELL),                                 │
│       signatureType: 0 (EOA),                                     │
│       timestamp: BigInt(Date.now()), // milliseconds!             │
│       metadata: bytes32Zero,         // for standard markets      │
│       builder: bytes32Zero,                                       │
│     }                                                              │
│                                                                    │
│  7. Call signTypedData (MetaMask popup appears)                   │
│     → EIP-712 domain: { name, version:"2", chainId:137, ... }    │
│     → User approves in wallet                                     │
│     → Returns 65-byte hex signature                               │
│                                                                    │
└───────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─── API SUBMISSION ────────────────────────────────────────────────┐
│                                                                    │
│  8. Serialize order to JSON (with exact types per spec above)     │
│                                                                    │
│  9. Generate HMAC-SHA256 L2 auth headers:                         │
│     POLY_ADDRESS, POLY_SIGNATURE, POLY_TIMESTAMP, POLY_NONCE     │
│                                                                    │
│  10. POST https://clob.polymarket.com/order                       │
│      Body: { order, owner, orderType, deferExec, postOnly }       │
│                                                                    │
└───────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─── CLOB MATCHING ─────────────────────────────────────────────────┐
│                                                                    │
│  11. CLOB validates:                                               │
│      ✓ EIP-712 signature (recovers signer address)               │
│      ✓ Indexed pUSD balance ≥ makerAmount                        │
│      ✓ pUSD allowance ≥ makerAmount                              │
│      ✓ Order fields are valid                                     │
│                                                                    │
│  12. CLOB matches with counterparty order book                    │
│                                                                    │
│  13. Returns:                                                     │
│      {                                                             │
│        "status": "matched",                                       │
│        "orderID": "0xa54add...",                                  │
│        "makingAmount": "0.999999",    ← pUSD spent               │
│        "takingAmount": "3.333332",    ← outcome tokens received  │
│        "transactionsHashes": ["0x9d182e..."],                     │
│        "success": true                                            │
│      }                                                             │
│                                                                    │
└───────────────────────────────────────────────────────────────────┘
            │
            ▼
        ✅ Trade Complete!
           Outcome tokens now in wallet
```

---

## 7. Key Files in Codebase

```
app/
├── services/trading/
│   └── signing.ts              ← EIP-712 domain, order types, serialize
│
├── hooks/
│   └── use-trading.ts          ← Main trading hook (wrap + sign + submit)
│
└── routes/api/trade/
    └── route.ts                ← Server-side API proxy to Polymarket CLOB
```

### `signing.ts` — Key Exports

```typescript
// EIP-712 Domain (V2)
export const ORDER_DOMAIN = {
  name: 'Polymarket CTF Exchange',
  version: '2',
  chainId: 137,
  verifyingContract: CTF_EXCHANGE,
}

// V2 Order Struct (11 fields)
export const ORDER_TYPES = {
  Order: [
    { name: 'salt',          type: 'uint256' },
    { name: 'maker',         type: 'address' },
    { name: 'signer',        type: 'address' },
    { name: 'tokenId',       type: 'uint256' },
    { name: 'makerAmount',   type: 'uint256' },
    { name: 'takerAmount',   type: 'uint256' },
    { name: 'side',          type: 'uint8'   },
    { name: 'signatureType', type: 'uint8'   },
    { name: 'timestamp',     type: 'uint256' },
    { name: 'metadata',      type: 'bytes32' },
    { name: 'builder',       type: 'bytes32' },
  ]
}

// Serializes the signed order to the exact JSON shape CLOB expects
export function serializeOrderPayload(order, signature, expiration): OrderPayload
```

---

## 8. Critical Discoveries & Gotchas

### 🔴 Gotcha 1: CLOB Uses Off-Chain Indexed Balance
The CLOB does NOT check live on-chain ERC20 balance. It checks its own indexed ledger. **Always wrap before trading** to trigger the indexer.

### 🔴 Gotcha 2: `salt` Must Be a Number, Not a String
```json
// ❌ WRONG - rejected
{ "salt": "7811311433085747" }

// ✅ CORRECT - accepted
{ "salt": 7811311433085747 }
```

### 🔴 Gotcha 3: `side` Must Be a String, Not a Number
```json
// ❌ WRONG - rejected
{ "side": 0 }

// ✅ CORRECT - accepted
{ "side": "BUY" }
```

### 🔴 Gotcha 4: `builder` is `bytes32` (66 chars), Not `address` (42 chars)
```typescript
// ❌ WRONG - rejected (address = 42 chars)
builder: "0x0000000000000000000000000000000000000000"

// ✅ CORRECT - accepted (bytes32 = 66 chars)
builder: "0x0000000000000000000000000000000000000000000000000000000000000000"
```

### 🔴 Gotcha 5: `timestamp` is in **Milliseconds**, Not Seconds
```typescript
// ❌ WRONG
timestamp: BigInt(Math.floor(Date.now() / 1000)) // seconds

// ✅ CORRECT
timestamp: BigInt(Date.now()) // milliseconds
```

### 🔴 Gotcha 6: `taker` and `expiration` Removed from EIP-712 Hash but Kept in JSON
These fields are no longer part of the cryptographic signature, but the JSON payload still needs them (CLOB uses them off-chain).

### 🔴 Gotcha 7: Domain Version Changed from `"1"` to `"2"`
This is a breaking change. Using version `"1"` with the new contract produces an invalid signature that cannot be verified.

### 🟡 Gotcha 8: Hot Reload May Not Apply Deep Utility Changes
Changes to `signing.ts` or `use-trading.ts` may require a full hard refresh (`Ctrl+Shift+R`) to take effect.

---

## 9. Error Reference

| Error Message | Root Cause | Fix |
|---|---|---|
| `"Invalid order payload"` | Wrong EIP-712 struct / wrong field types | Check V2 ORDER_TYPES and JSON serialization |
| `"not enough balance / allowance"` | CLOB indexer hasn't seen fresh wrap event | Always wrap pUSD before trading |
| `"invalid signature"` | Wrong domain name/version or removed fields in struct | Verify V2 domain and struct fields |
| `"market not found"` | Invalid tokenId | Use correct token ID from market API |
| `400 Bad Request` | Usually payload type mismatch | Check salt (number), side (string), builder (bytes32) |

---

## 10. Summary for Non-Technical Stakeholders

### What We Built
A custom trading interface for Polymarket V2 that handles the entire order lifecycle programmatically — from converting user funds into the correct token format, to cryptographically signing orders, to submitting them to the exchange API.

### Why It Was Complex
Polymarket completely redesigned their trading protocol in V2. They changed:
- The smart contract (new address on Polygon)
- The cryptographic signing schema (new fields, removed old fields, different data types)
- The collateral system (new pUSD token required instead of USDC.e)
- The balance tracking mechanism (off-chain indexer, not live on-chain)

None of this was documented publicly. We reverse-engineered the exact V2 wire protocol by reading the official Polymarket SDK source code from `node_modules` and validating every field type against actual API responses.

### Key Technical Achievement
We discovered that the Polymarket CLOB backend uses an **off-chain indexed balance ledger** — not live blockchain state — for pre-trade balance validation. This is a non-obvious architectural decision that caused the `"not enough balance / allowance"` error even when funds were clearly present on-chain. The fix — always triggering a fresh wrap transaction before each trade — ensures the off-chain ledger is always updated and trade submission always succeeds.

### Business Impact
- ✅ Users can place BUY orders on any Polymarket prediction market
- ✅ Automatic USDC.e → pUSD conversion, invisible to the user
- ✅ Cryptographically secure orders verified on the Polygon blockchain
- ✅ End-to-end flow works with standard MetaMask / Rabby wallets

---

*Documentation generated from actual implementation. Contract addresses verified against Polymarket's official `@polymarket/clob-client-v2` npm package.*
