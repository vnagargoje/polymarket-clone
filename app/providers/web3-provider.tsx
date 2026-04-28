'use client';

import {
    RainbowKitProvider,
    darkTheme,
    getDefaultConfig,
} from '@rainbow-me/rainbowkit';
import { WagmiProvider, http, fallback } from 'wagmi';
import {
    polygon,
    mainnet,
    base,
    arbitrum,
} from 'wagmi/chains';
import { ReactNode } from 'react';

// Robust RPC endpoints with fallbacks to ensure high availability and bypass CORS/relative URL issues.
// WalletConnect requires absolute HTTPS URLs for RPC endpoints.
const RPC_CONFIG = {
    [mainnet.id]: [
        'https://eth.llamarpc.com',
        'https://ethereum-rpc.publicnode.com',
        'https://eth.drpc.org',
    ],
    [polygon.id]: [
        'https://polygon-rpc.com',
        'https://polygon-bor-rpc.publicnode.com',
        'https://polygon.drpc.org',
    ],
    [base.id]: [
        'https://mainnet.base.org',
        'https://base-rpc.publicnode.com',
        'https://base.llamarpc.com',
    ],
    [arbitrum.id]: [
        'https://arb1.arbitrum.io/rpc',
        'https://arbitrum-one-rpc.publicnode.com',
        'https://arbitrum.llamarpc.com',
    ],
};

const config = getDefaultConfig({
    appName: 'Blindspot',
    projectId: 'ec949cc9fbf3c3b29d9d0b9bc292f5a7',
    chains: [polygon, mainnet, base, arbitrum],
    transports: {
        [mainnet.id]: fallback(RPC_CONFIG[mainnet.id].map((url) => http(url))),
        [polygon.id]: fallback(RPC_CONFIG[polygon.id].map((url) => http(url))),
        [base.id]: fallback(RPC_CONFIG[base.id].map((url) => http(url))),
        [arbitrum.id]: fallback(RPC_CONFIG[arbitrum.id].map((url) => http(url))),
    },
    batch: {
        multicall: true,
    },
    ssr: true,
});

interface Web3ProviderProps {
    children: ReactNode;
}

export function AppWeb3Provider({ children }: Web3ProviderProps) {
    return (
        <WagmiProvider config={config}>
            <RainbowKitProvider
                theme={darkTheme({
                    accentColor: '#3b82f6',
                    accentColorForeground: 'white',
                    borderRadius: 'medium',
                })}
                modalSize="compact"
            >
                {children}
            </RainbowKitProvider>
        </WagmiProvider>
    );
}
