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
        // sigType=2: Polymarket-hosted Gnosis Safe; sigType=3: relayer deposit wallet.
        // Both are "proxy" wallets — the actual funder/trader is the deployed contract,
        // not the signer EOA. Return the proxy address so all balance/activity checks
        // reflect the correct trading wallet.
        if ((trading.signatureType === 2 || trading.signatureType === 3) && trading.proxyAddress) {
            return trading.proxyAddress as Address;
        }
        return address as Address;
    }, [address, trading.proxyAddress, trading.signatureType]);

    return {
        walletAddress,
        isProxyWallet: !!address && (trading.signatureType === 2 || trading.signatureType === 3) && !!trading.proxyAddress,
    };
}