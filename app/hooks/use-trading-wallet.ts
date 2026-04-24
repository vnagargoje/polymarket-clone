import { useMemo } from 'react';
import { useAccount } from 'wagmi';
import { type Address } from 'viem';
import { useStore } from '~/stores/useStore';

export function useTradingWallet() {
    const { address } = useAccount();
    const { trading } = useStore();

    const walletAddress = useMemo<Address | undefined>(() => {
        if (!address) {
            return undefined;
        }
        if (trading.signatureType === 2 && trading.proxyAddress) {
            return trading.proxyAddress as Address;
        }
        return address as Address;
    }, [address, trading.proxyAddress, trading.signatureType]);

    return {
        walletAddress,
        isProxyWallet: !!address && trading.signatureType === 2 && !!trading.proxyAddress,
    };
}