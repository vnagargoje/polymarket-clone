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

// USDC contract address on Polygon (PoS)
const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;

export function useWalletSync() {
    const { address, isConnected, status } = useAccount();
    const { setWalletAddress, setTradingState, resetTradingState } = useStore();
    const wasConnectedRef = useRef(false);

    // Fetch on-chain USDC balance (Polygon mainnet)
    const { data: usdcBalance } = useBalance({
        address,
        token: POLYGON_USDC,
        chainId: polygon.id,
        // Refetch every 15 seconds so balance stays fresh after trades
        query: { refetchInterval: 5_000 },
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
                resetTradingState();
            }
            wasConnectedRef.current = false;
            return;
        }

        wasConnectedRef.current = true;

        const tradingOwner = useStore.getState().trading.ownerAddress;
        if (tradingOwner && tradingOwner.toLowerCase() !== address.toLowerCase()) {
            resetTradingState();
        }
    }, [address, isConnected, status, resetTradingState]);

    // Sync USDC balance (as a plain dollar number) into store
    useEffect(() => {
        const dollars = usdcBalance ? parseFloat(usdcBalance.formatted) : 0;
        setTradingState('balance', dollars);
    }, [usdcBalance, setTradingState]);
}
