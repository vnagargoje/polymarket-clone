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
import { useAccount, useBalance, useAccountEffect } from 'wagmi';
import { polygon } from 'wagmi/chains';
import { useStore } from '~/stores/useStore';

// USDC contract address on Polygon (PoS)
const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as const;

export function useWalletSync() {
    const { address, isConnected } = useAccount();
    const { setWalletAddress, setTradingState } = useStore();

    // Log connection events for debugging and lifecycle management
    useAccountEffect({
        onConnect(data) {
            console.log('[Wallet] Connected successfully:', {
                address: data.address,
                chainId: data.chainId,
                connector: data.connector?.name
            });
        },
        onDisconnect() {
            console.log('[Wallet] Disconnected');
            setWalletAddress(null);
            setTradingState('balance', 0);
        },
    });

    // Fetch on-chain USDC balance (Polygon mainnet)
    const { data: usdcBalance, error: balanceError } = useBalance({
        address,
        token: POLYGON_USDC,
        chainId: polygon.id,
        // Refetch every 15 seconds so balance stays fresh after trades
        query: {
            refetchInterval: 15_000,
            enabled: isConnected && !!address
        },
    });

    if (balanceError) {
        console.error('[Wallet] Failed to fetch USDC balance:', balanceError);
    }

    // Sync wallet address into store
    useEffect(() => {
        if (isConnected && address) {
            setWalletAddress(address);
        } else {
            setWalletAddress(null);
        }
    }, [address, isConnected, setWalletAddress]);

    // Sync USDC balance (as a plain dollar number) into store
    useEffect(() => {
        const dollars = usdcBalance ? parseFloat(usdcBalance.formatted) : 0;
        setTradingState('balance', dollars);
        if (usdcBalance) {
            console.log('[Wallet] Balance synced:', dollars, 'USDC');
        }
    }, [usdcBalance, setTradingState]);
}
