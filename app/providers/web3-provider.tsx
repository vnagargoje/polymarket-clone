'use client';

import {
    getDefaultConfig,
    RainbowKitProvider,
    darkTheme,
} from '@rainbow-me/rainbowkit';
import { WagmiProvider } from 'wagmi';
import {
    polygon,
    mainnet,
    base,
    arbitrum,
    optimism,
    bsc,
    linea,
    avalanche,
    scroll,
    polygonAmoy,
} from 'wagmi/chains';
import { ReactNode } from 'react';

const config = getDefaultConfig({
    appName: 'SURGE',
    projectId: 'ec949cc9fbf3c3b29d9d0b9bc292f5a7', // Public example ID for development
    chains: [polygon, mainnet, base, arbitrum, optimism, bsc, avalanche, linea, scroll, polygonAmoy],
    ssr: false,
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
            >
                {children}
            </RainbowKitProvider>
        </WagmiProvider>
    );
}
