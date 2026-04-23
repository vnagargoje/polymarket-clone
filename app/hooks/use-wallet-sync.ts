/**
 * useWalletSync
 *
 * Syncs live wallet state into the Zustand store on every render cycle so any
 * component can read the connected address and real USDC balance from the store
 * without needing direct wagmi imports.
 *
 * Mount this once in root.tsx (inside the Web3 + Query providers).
 */

import { useEffect } from 'react';
import { useAccount, useBalance } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { useStore } from '~/stores/useStore';

// USDC contract address on Polygon (PoS)
const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;

export function useWalletSync() {
    const { address, isConnected } = useAccount();
    const { setWalletAddress, setTradingState } = useStore();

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

    // Sync USDC balance (as a plain dollar number) into store
    useEffect(() => {
        const dollars = usdcBalance ? parseFloat(usdcBalance.formatted) : 0;
        setTradingState('balance', dollars);
    }, [usdcBalance, setTradingState]);
}
