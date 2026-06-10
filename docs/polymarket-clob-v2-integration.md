# Polymarket CLOB V2 — Technical Integration Documentation

> **Status:** ✅ Live & Working on Polygon Mainnet  
> **Last Updated:** May 2026  
> **Author:** Engineering Team

---

## Table of Contents

1. [System Architecture Overview](#1-system-architecture-overview)
2. [Smart Contract Addresses](#2-smart-contract-addresses)
3. [Collateral Flow — USDC.e vs pUSD](#3-collateral-flow--usdce-vs-pusd)
4. [EIP-712 & POLY_1271 Signatures](#4-eip-712--poly_1271-signatures)
5. [JSON Payload Specification](#5-json-payload-specification)
6. [Complete Trade Flow (Step by Step)](#6-complete-trade-flow-step-by-step)
7. [Key Files in Codebase](#7-key-files-in-codebase)
8. [Critical Discoveries & Gotchas](#8-critical-discoveries--gotchas)
9. [Error Reference](#9-error-reference)

---

## 1. System Architecture Overview

```
┌─────────────────────────────────┐
│      User's Browser (EOA)       │
│  MetaMask / Rabby / Wallet      │
└────────────────┬────────────────┘
                 │ EIP-712 / POLY_1271 Signature
                 ▼
┌─────────────────────────────────┐
│   Our App (React Router v7)     │
│   Viem + Wagmi + xior Client    │
│                                 │
│  ┌───────────────────────────┐  │
│  │   useTrading / signing.ts │  │  ← Main trading interfaces
│  │   useEnableTrading        │  │  ← Wallet state resolver
│  │   /api/trade/route.ts     │  │  ← Server L2 HMAC proxy
│  │   /api/trading-wallet     │  │  ← Proxy address resolver
│  └───────────────────────────┘  │
└────────────────┬────────────────┘
                 │ Signed Order & L2 Credentials
                 ▼
┌─────────────────────────────────┐
│   Polymarket CLOB API           │
│   https://clob.polymarket.com   │
│                                 │
│   - Decodes signatures          │
│   - Verifies L2 signatures      │
│   - Matches orders off-chain    │
└────────────────┬────────────────┘
                 │ Settles matched transaction
                 ▼
┌─────────────────────────────────┐
│   Polygon Blockchain            │
│   CTF Exchange V2 Contract      │
│   0xE111180000d2663C0091e4...   │
│                                 │
│   - Transfers pUSD & tokens     │
│   - Executes off-chain matched  │
└─────────────────────────────────┘
```

---

## 2. Smart Contract Addresses

| Contract | Address | Network | Description |
|---|---|---|---|
| **CTF Exchange V2** | `0xE111180000d2663C0091e4f400237545B87B996B` | Polygon | Primary matching and settlement contract |
| **NegRisk CTF Exchange V2** | `0xe2222d279d744050d28e00520010520000310F59` | Polygon | Settlement for multi-outcome risk markets |
| **pUSD (Collateral Token)** | `0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB` | Polygon | Core V2 collateral token (not USDC.e) |
| **USDC.e (Legacy)** | `0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174` | Polygon | Legacy bridged USDC (used for old V1 claims) |
| **Conditional Tokens (CTF)** | `0x4D97DCd97eC945f40cF65F87097ACe5EA0476045` | Polygon | Outcome ERC-1155 token registry |

---

## 3. Collateral Flow — USDC.e vs pUSD

### Why pUSD?
Polymarket V2 completely deprecated standard USDC/USDC.e for active order matching. The exchange requires **pUSD** ("Polymarket USD") as the collateral token. pUSD is a 1:1 wrapper token.
* **BUY orders** require pUSD balance and allowance granted to the CTF Exchange V2 contracts.
* **SELL orders** do not require collateral but require setApprovalForAll granted on the `Conditional Tokens (CTF)` contract.

### ⚠️ Critical Discovery: CLOB Balance Indexing Cache
The Polymarket CLOB backend does **NOT** read live, real-time on-chain ERC20 balances directly from the block header when validating incoming orders. Instead, it relies on its own **off-chain indexed ledger**.
* **The Problem**: If a user performs a fresh deposit or ERC20 wrap transaction, the CLOB off-chain balance ledger might reject immediate order submissions with `"not_enough_balance"` because it has not yet processed the transfer event.
* **The Solution**: Before order placement, the frontend triggers a forced balance check on the CLOB backend using the `/balance-allowance/update` API proxy. This forces the CLOB backend to re-verify on-chain state, syncing the cache.

---

## 4. EIP-712 & POLY_1271 Signatures

Polymarket V2 supports three distinct wallet modes and signature specifications:

| Value | Name | Signing Schema | Funder (maker) | Signer (signer) | Description |
|---|---|---|---|---|---|
| **0** | `EOA` | EIP-712 `Order` | Connected EOA | Connected EOA | Direct browser-based wallet (MetaMask, Rabby) |
| **2** | `POLY_GNOSIS_SAFE` | EIP-712 `Order` | Gnosis Safe Proxy | Connected EOA | Polymarket email/social hosted wallet |
| **3** | `POLY_1271` | ERC-7739 `TypedDataSign` | Deposit Wallet Proxy | Deposit Wallet Proxy | Polymarket V2-linked deposit contract |

### EIP-712 Domain (V2)
```typescript
export const ORDER_DOMAIN = {
    name: 'Polymarket CTF Exchange',
    version: '2',
    chainId: 137,
    verifyingContract: CTF_EXCHANGE,
} as const;
```

### Signature wire format for `signatureType 3` (POLY_1271 / ERC-7739)
The `POLY_1271` signature wraps the inner cryptographic EOA signature with the contract's domain parameters, enabling the CTF contract to verify signatures securely:
```
innerSig (65 bytes) 
|| appDomainSep (32 bytes) 
|| contentsHash (32 bytes) 
|| ORDER_TYPE_STRING (UTF-8 bytes) 
|| length (2-byte big-endian uint16)
```

---

## 5. JSON Payload Specification

All values sent to `POST /order` must be serialized to their exact required types:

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
    "signatureType": 2,
    "timestamp": "1777554891225",
    "expiration": "0",
    "metadata": "0x0000000000000000000000000000000000000000000000000000000000000000",
    "builder": "0x0000000000000000000000000000000000000000000000000000000000000000",
    "signature": "0x554a837f7db23c39f6..."
  },
  "owner": "e9633934-7580-6df8-a83b-16909bbf233f",
  "orderType": "GTC",
  "deferExec": false,
  "postOnly": false
}
```

### Critical Serializations:
* **`salt`**: Must be a JSON **number** (not string). Generates as a safe 53-bit integer fitting in `Number.MAX_SAFE_INTEGER` to prevent scientific notation conversion.
* **`side`**: Serialized as string `"BUY"` or `"SELL"`.
* **`timestamp`**: Current epoch in **milliseconds** as string.
* **`builder` & `metadata`**: Must be standard 66-character bytes32 strings (`0x` + 64 hex characters).

---

## 6. Complete Trade Flow (Step by Step)

1. **Parameters Calculation**: Core inputs (shares and prices) are converted using `computeBuyAmounts` or `computeSellAmounts`, applying the respective tick-size decimal thresholds.
2. **On-Chain Preflight Read**: Verifies the funder's live balance and allowances on-chain. This avoids signature prompts when transactions would fail due to insufficient funds.
3. **CLOB Balance Cache Refresh**: For `signatureType 2` or `3`, triggers `/balance-allowance/update` before submitting the order payload.
4. **Signature Prompt**: Formulates the required `Order` struct and prompts the EOA to sign.
5. **Proxy Submit**: The client forwards the signed order structure to the server-side proxy `/api/trade` which generates the necessary `POLY_SIGNATURE` HMAC headers and posts to the CLOB.

---

## 7. Key Files in Codebase

- `app/services/trading/signing.ts`: Holds cryptographic types, domains, POLY_1271 builders, and buy/sell amount solvers.
- `app/hooks/use-trading.ts`: Executes order validation, preflights, signature calls, and manages the Resting Order Heartbeat.
- `app/routes/api/trade/route.ts`: Evaluates action arguments, computes L2 HMAC-SHA256 headers, and proxies requests to Polymarket.

---

## 8. Critical Discoveries & Gotchas

1. **Heartbeat requirement**: resting limit orders (`GTC`) require the heartbeat hook to ping the CLOB server every 5 seconds. If the heartbeat drops, the CLOB server automatically cancels resting orders to safeguard users.
2. **L2 Secret conversion**: L2 secrets are URL-safe base64 strings containing `-` and `_`. Before generating HMAC hashes in the server route, characters must be parsed back to standard base64 format (`+` and `/`) and padded with `=`.

---

## 9. Error Reference

- `"Invalid order payload"`: Struct mismatches or non-numeric salts.
- `"insufficient balance"`: CLOB cache indexing lag. Force a cache refresh.
- `"signer mismatch"`: Persisted API keys were generated by a different EOA than the connected wallet. Wipe store and re-run Step 2 API activation.
