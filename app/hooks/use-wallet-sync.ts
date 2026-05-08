/**
 * useWalletSync
 *
 * Syncs live wallet state into the Zustand store on every render cycle so any
 * component can read the connected address and real USDC balance from the store
 * without needing direct wagmi imports.
 *
 * Mount this once in root.tsx (inside the Web3 + Query providers).
 */

import { useEffect, useRef } from 'react';
import { useAccount, useBalance } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { useStore } from '~/stores/useStore';

// pUSD on Polygon — Polymarket V2 collateral token
const POLYGON_PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as const;

export function useWalletSync() {
    const { address, isConnected, status } = useAccount();
    const { setWalletAddress, setTradingState, resetTradingState } = useStore();
    const wasConnectedRef = useRef(false);

    // Determine the effective wallet: use the Trading Wallet (Safe/proxy or deposit wallet)
    // when configured, otherwise fall back to the connected EOA.
    const trading = useStore((s) => s.trading);
    const effectiveAddress =
        (trading.signatureType === 2 || trading.signatureType === 3) && trading.proxyAddress
            ? (trading.proxyAddress as `0x${string}`)
            : address;

    // Fetch on-chain pUSD balance from the EFFECTIVE wallet (proxy when available)
    const { data: pusdBalance } = useBalance({
        address: effectiveAddress,
        token: POLYGON_PUSD,
        chainId: polygon.id,
        query: { enabled: !!effectiveAddress, refetchInterval: 10_000 },
    });

    // Sync wallet address into store
    useEffect(() => {
        setWalletAddress(isConnected && address ? address : null);
    }, [address, isConnected, setWalletAddress]);

    // Ensure persisted trading credentials never leak across EOAs.
    // CLOB v2 binds API keys to the signing address; stale keys cause
    // "order signer address has to be the address of the API KEY".
    //
    // IMPORTANT: only reset on a *real* disconnect (was connected, now isn't)
    // or on an EOA switch. wagmi spends the first render or two in
    // 'connecting'/'reconnecting' before auto-reconnect lands — wiping state
    // there nukes persisted trading flags on every page reload and forces the
    // EnableTrading modal to reopen on the next place-order click.
    useEffect(() => {
        if (status === 'connecting' || status === 'reconnecting') {
            return;
        }

        if (!isConnected || !address) {
            if (wasConnectedRef.current) {
                // Only reset on a genuine user-initiated disconnect, not page refresh.
                // Trading wallet config is preserved in localStorage; the wagmi
                // reconnect will restore isConnected momentarily.
                resetTradingState();
            }
            wasConnectedRef.current = false;
            return;
        }

        wasConnectedRef.current = true;

        const tradingOwner = useStore.getState().trading.ownerAddress;
        if (tradingOwner && tradingOwner.toLowerCase() !== address.toLowerCase()) {
            // Different EOA connected — clear everything so stale proxy/keys
            // are not used for another user's account.
            resetTradingState();
        }
    }, [address, isConnected, status, resetTradingState]);

    // Sync the pUSD balance of the effective wallet into the store so
    // every component reading trading.balance sees the Trading Wallet amount.
    useEffect(() => {
        const dollars = pusdBalance ? parseFloat(pusdBalance.formatted) : 0;
        setTradingState('balance', Number.isFinite(dollars) ? dollars : 0);
    }, [pusdBalance, setTradingState]);
}
