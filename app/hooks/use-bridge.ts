import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import type { BridgeAsset, DepositAddresses, BridgeStatusResponse } from '~/types';

/**
 * Hook to fetch supported assets for bridging from Polymarket Bridge API.
 */
export function useSupportedAssets() {
    return useQuery({
        queryKey: ['bridge-assets'],
        queryFn: async () => {
            const { data } = await axios.get<{ supportedAssets: BridgeAsset[] }>('/api/bridge-assets');
            return data.supportedAssets;
        },
        staleTime: 1000 * 60 * 5, // 5 minutes
    });
}

/**
 * Hook to register a wallet and get deposit addresses from the bridge.
 */
export function useBridgeDeposit() {
    return useMutation({
        mutationFn: async (address: string) => {
            const { data } = await axios.post<DepositAddresses>('/api/bridge-deposit', { address });
            return data;
        },
    });
}

/**
 * Hook to track bridge deposit status for a given address.
 */
export function useBridgeStatus(address: string | undefined, enabled = false) {
    const queryClient = useQueryClient();

    return useQuery({
        queryKey: ['bridge-status', address],
        queryFn: async () => {
            if (!address) return null;
            const { data } = await axios.get<BridgeStatusResponse>(`/api/bridge-status?address=${address}`);
            return data;
        },
        enabled: enabled && !!address,
        refetchInterval: (query) => {
            // Refetch every 10 seconds if there are pending deposits
            const data = query.state.data as BridgeStatusResponse | null;
            if (data?.status === 'pending' || (data?.deposits && data.deposits.length > 0)) {
                return 10000;
            }
            return false;
        },
    });
}
