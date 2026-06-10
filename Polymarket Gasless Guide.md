# Polymarket Gasless Guide: Fees & Architecture

This document provides a clear breakdown of the "Gasless" trading experience on Polymarket and explains when network fees (gas) are required.

## Gas Fees Breakdown

| Action | Status | Who Pays? | Description |
| :--- | :--- | :--- | :--- |
| **Deposit Funds** | ⛽ **Gas Required** | **User** | Moving assets from a personal wallet (MetaMask) into the bridge is a standard on-chain transfer. |
| **Deploy Wallet** | 🟢 **Gasless** | **Polymarket** | The relayer pays the gas to create your Trading Wallet (Safe) on-chain. |
| **Enable Trading** | 🟢 **Gasless** | **Polymarket** | Generating API keys via message signatures is free for the user. |
| **Approve Tokens** | 🟢 **Gasless** | **Polymarket** | Permission for the exchange to use your pUSD is paid for by the relayer. |
| **Placing Orders** | 🟢 **Gasless** | **Polymarket** | All Buy/Sell orders use off-chain signatures; user pays $0.00 gas. |
| **Canceling Orders** | 🟢 **Gasless** | **Polymarket** | Order cancellations are handled gaslessly by the relayer. |
| **Withdrawals** | 🟢 **Gasless** | **Polymarket** | Moving funds back to your personal wallet is paid for by Polymarket. |

---

## Technical Explanation

### 1. The Relayer Architecture
Polymarket utilizes a **Relayer** system to provide a "gasless" experience. When you trade or set up your account, you aren't sending a transaction directly to the blockchain. Instead:
1. You provide a **Digital Signature** (free).
2. The **Polymarket Relayer** receives your signature.
3. The Relayer wraps your signature into a transaction and submits it to the Polygon network.
4. The Relayer **pays the MATIC gas fee** using its own funds.

### 2. Why Deposits Require Gas
A deposit is a transfer **out of your personal wallet**. Because your wallet (e.g., MetaMask) is self-custodial, only you have the private keys to authorize a move. Since the Relayer does not have access to your private keys, it cannot "force" a transaction out of your wallet or pay for it. Therefore, the user must pay the tiny Polygon network fee for the initial deposit.

### 3. The "Automatic" Bridging Process
When you bridge assets (like MATIC or USDC) to Polymarket:
- The system detects your deposit on the source chain.
- It automatically "swaps" and "wraps" those assets into **pUSD** (the platform's collateral).
- This process is handled by a "Collateral Onramp" smart contract. It is automatic, but it requires a few minutes for network confirmations to ensure security.

---

## Summary for Stakeholders
> "The platform is designed to be **Gasless for all platform-internal actions** (Trading and Withdrawals) to maximize user retention and speed. The only 'Gas' required is for the **Initial Entry (Deposit)**, which is a standard blockchain requirement for moving funds from private custody into the platform's trading ecosystem."
