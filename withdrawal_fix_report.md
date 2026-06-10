# Technical Report: Polymarket Gasless Withdrawal Fix

## 1. Issue Overview
The gasless withdrawal flow from the Trading Wallet to the Connected Wallet was failing due to three primary reasons:
- **Relayer Method Mismatch**: The application was attempting to execute withdrawals using the standard Safe execution path (`execute`) for accounts identified as "Deposit Wallets" (Signature Type 3).
- **MetaMask RPC Error (-32603)**: MetaMask was blocking signature requests with the error: *"External signature requests cannot use internal accounts as the verifying contract."*
- **Wallet Registration Failure**: Incorrect address parameters were being passed to the relayer backend, causing "wallet not registered" errors.

## 2. Changes & Fixes Implemented

### A. Dynamic Relayer Routing (Type 2 vs. Type 3)
We implemented a conditional execution path in `DepositModal.tsx` based on the user's `signatureType`:
- **Type 2 (Gnosis Safe)**: Continues to use `relayer.execute()`.
- **Type 3 (Deposit Wallet)**: Now correctly uses `relayer.executeDepositWalletBatch()`. This aligns with the Polymarket Relayer backend's validation logic for ERC-1271 compatible deposit wallets.

### B. Deployment Verification & Polling
Added a mandatory `isProxyDeployed` check before withdrawal:
- The app now verifies if the proxy bytecode exists on-chain.
- If the wallet is not yet deployed, it triggers a `relayer.deploy()` or `relayer.deployDepositWallet()` call and waits for on-chain confirmation before proceeding with the withdrawal signature.

### C. MetaMask EIP-712 Domain Fix
Resolved the MetaMask "internal account" block by:
- **Checksumming Addresses**: Using `getAddress` from `viem` to ensure all addresses in the signature domain are EIP-55 compliant.
- **Correct Parameter Mapping**: Corrected the `executeDepositWalletBatch` call to pass the **Trading Wallet (Proxy)** address as the `verifyingContract`, ensuring the relayer backend can validate the signature against the registered wallet.

### D. Enhanced Reliability
- Added automatic fallback logic to handle edge cases where account types might be misidentified.
- Integrated comprehensive logging (`[Withdraw]`) for easier debugging of future transaction failures.

## 3. Current Status
The withdrawal flow is now fully operational for both Safe and Deposit Wallet account types. Gasless transactions are correctly routed, signed, and broadcast via the Polymarket Relayer API.
