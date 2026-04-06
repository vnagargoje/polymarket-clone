'use client';

import {
    RainbowKitProvider,
    darkTheme,
    getDefaultConfig,
} from '@rainbow-me/rainbowkit';
import { WagmiProvider, http } from 'wagmi';
import {
    polygon,
    mainnet,
    base,
    arbitrum,
} from 'wagmi/chains';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactNode } from 'react';

// Route all RPC calls through our server proxy to avoid CORS issues
function proxyTransport(chainId: number) {
    return http(`/api/rpc?chainId=${chainId}`);
}

const config = getDefaultConfig({
    appName: 'SURGE',
    projectId: (typeof process !== 'undefined' && process.env.WALLETCONNECT_PROJECT_ID) || 'ec949cc9fbf3c3b29d9d0b9bc292f5a7',
    chains: [polygon, mainnet, base, arbitrum],
    transports: {
        [polygon.id]:  proxyTransport(polygon.id),
        [mainnet.id]:  proxyTransport(mainnet.id),
        [base.id]:     proxyTransport(base.id),
        [arbitrum.id]: proxyTransport(arbitrum.id),
    },
    ssr: false,
});

const queryClient = new QueryClient();

interface Web3ProviderProps {
    children: ReactNode;
}

export function AppWeb3Provider({ children }: Web3ProviderProps) {
    return (
        <WagmiProvider config={config}>
            <QueryClientProvider client={queryClient}>
                <RainbowKitProvider
                    theme={darkTheme({
                        accentColor: '#3b82f6',
                        accentColorForeground: 'white',
                        borderRadius: 'medium',
                    })}
                >
                    {children}
                </RainbowKitProvider>
            </QueryClientProvider>
        </WagmiProvider>
    );
}
