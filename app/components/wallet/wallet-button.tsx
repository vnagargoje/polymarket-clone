
'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useEffect, useState, useRef } from 'react';
import { useConnect, useAccount, useDisconnect } from 'wagmi';
import { Button } from '~/components/ui/button';
import { ChevronDown, Copy, Settings, LogOut, Check } from 'lucide-react';

/**
 * WalletButton uses ConnectButton.Custom to:
 * 1. Bypasses the select modal and triggers MetaMask directly if not connected.
 * 2. Shows a custom-styled account and chain menu once connected.
 */
export function WalletButton() {
    const [mounted, setMounted] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const { connect, connectors } = useConnect();
    const { disconnect } = useDisconnect();
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const copyAddress = (address: string) => {
        navigator.clipboard.writeText(address);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    if (!mounted) {
        return (
            <div className="h-9 w-32 bg-secondary/20 animate-pulse rounded-md" />
        );
    }

    return (
        <ConnectButton.Custom>
            {({
                account,
                chain,
                openAccountModal,
                openChainModal,
                openConnectModal,
                authenticationStatus,
                mounted: rainbowMounted,
            }: any) => {
                const ready = rainbowMounted && authenticationStatus !== 'loading';
                const connected = ready && account && chain && (!authenticationStatus || authenticationStatus === 'authenticated');

                if (!connected) {
                    return (
                        <Button
                            onClick={() => {
                                // Try to find the MetaMask connector directly
                                const mmConnector = connectors.find(c =>
                                    c.id.toLowerCase().includes('metamask') ||
                                    c.name.toLowerCase().includes('metamask')
                                );
                                if (mmConnector) {
                                    connect({ connector: mmConnector });
                                } else {
                                    // Fallback to injected if metamask specific is not found
                                    const injectedConnector = connectors.find(c => c.id === 'injected');
                                    if (injectedConnector) {
                                        connect({ connector: injectedConnector });
                                    } else {
                                        openConnectModal();
                                    }
                                }
                            }}
                            className="bg-blue-600 hover:bg-blue-700 text-white rounded-[6px] h-9 px-4 text-[14px] font-semibold transition-colors"
                        >
                            Connect Wallet
                        </Button>
                    );
                }

                if (chain.unsupported) {
                    return (
                        <Button onClick={openChainModal} variant="destructive" size="sm" className="h-9 px-4">
                            Wrong network
                        </Button>
                    );
                }

                return (
                    <div className="relative flex items-center gap-3" ref={menuRef}>
                        {/* Network Button */}
                        <button
                            onClick={openChainModal}
                            className="flex items-center gap-2 px-2.5 py-1.5 h-9 bg-[#1c1f26] hover:bg-[#252830] border border-[#2a2d35] rounded-lg transition-colors group"
                        >
                            {chain.hasIcon && (
                                <div className="w-5 h-5 rounded-full overflow-hidden flex items-center justify-center">
                                    {chain.iconUrl && (
                                        <img
                                            alt={chain.name ?? 'Chain icon'}
                                            src={chain.iconUrl}
                                            className="w-full h-full object-cover"
                                        />
                                    )}
                                </div>
                            )}
                            <span className="hidden sm:inline text-[13px] font-semibold text-foreground">
                                {chain.name}
                            </span>
                        </button>

                        {/* Custom Profile Dropdown Toggle */}
                        <div className="relative">
                            <button
                                onClick={() => setIsMenuOpen(!isMenuOpen)}
                                className={`flex items-center gap-2 p-1 pl-1 pr-2 h-10 rounded-full transition-all ${isMenuOpen ? 'bg-[#1c1f26]' : 'hover:bg-[#1c1f26]'}`}
                            >
                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#ff0080] via-[#7928ca] to-[#ff0080] border-2 border-white/10" />
                                <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {/* Dropdown Menu */}
                            {isMenuOpen && (
                                <div className="absolute right-0 mt-2 w-64 bg-[#121418] border border-[#2a2d35] rounded-xl shadow-2xl overflow-hidden z-[100]">
                                    <div className="p-4">
                                        <div className="flex items-start justify-between mb-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#ff0080] via-[#7928ca] to-[#ff0080]" />
                                                <div className="flex flex-col">
                                                    <span className="text-[15px] font-bold text-foreground">
                                                        {account.displayBalance ? `${account.displayBalance}` : account.address.slice(0, 6) + '...' + account.address.slice(-4)}
                                                    </span>
                                                    <div className="flex items-center gap-1.5 text-muted-foreground">
                                                        <span className="text-[12px] font-medium leading-none">
                                                            {account.displayName.length > 15 ? account.displayName.slice(0, 12) + '...' : account.displayName}
                                                        </span>
                                                        <button
                                                            onClick={() => copyAddress(account.address)}
                                                            className="p-1 hover:bg-white/5 rounded transition-colors"
                                                        >
                                                            {copied ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                            <button className="p-1.5 hover:bg-white/5 rounded-lg transition-colors mt-1">
                                                <Settings className="w-4.5 h-4.5 text-muted-foreground stroke-[1.5]" />
                                            </button>
                                        </div>

                                        <div className="h-[1px] bg-[#2a2d35] -mx-4 mb-4" />

                                        <div className="space-y-1">
                                            <button
                                                onClick={() => {
                                                    setIsMenuOpen(false);
                                                    openAccountModal();
                                                }}
                                                className="w-full flex items-center gap-3 px-3 py-2 text-[13px] font-medium text-foreground hover:bg-[#1c1f26] rounded-lg transition-colors text-left"
                                            >
                                                Wallet Details
                                            </button>
                                            <button
                                                onClick={() => {
                                                    disconnect();
                                                    setIsMenuOpen(false);
                                                }}
                                                className="w-full flex items-center gap-3 px-3 py-2 text-[13px] font-medium text-red-500 hover:bg-red-500/5 rounded-lg transition-colors text-left"
                                            >
                                                <LogOut className="w-4 h-4" />
                                                Log Out
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                );
            }}
        </ConnectButton.Custom>
    );
}



// 2
// 'use client';

// import { ConnectButton } from '@rainbow-me/rainbowkit';
// import { useEffect, useState } from 'react';

// export function WalletButton() {
//     const [mounted, setMounted] = useState(false);
//     useEffect(() => {
//         setMounted(true);
//     }, []);

//     if (!mounted) {
//         return (
//             <div className="h-9 w-32 bg-secondary/20 animate-pulse rounded-md" />
//         );
//     }

//     return (
//         <ConnectButton
//             accountStatus="address"
//             showBalance={false}
//             chainStatus="icon"
//         />
//     );
// }

// 3
// 'use client';

// import { ConnectButton } from '@rainbow-me/rainbowkit';
// import { useEffect, useState } from 'react';
// import { useConnect, useAccount } from 'wagmi';
// import { Button } from '~/components/ui/button';

// /**
//  * WalletButton uses ConnectButton.Custom to:
//  * 1. Bypasses the select modal and triggers MetaMask directly if not connected.
//  * 2. Shows a custom-styled account and chain menu once connected.
//  */
// export function WalletButton() {
//     const [mounted, setMounted] = useState(false);
//     const { connect, connectors } = useConnect();
//     const { isConnected } = useAccount();

//     useEffect(() => {
//         setMounted(true);
//     }, []);

//     if (!mounted) {
//         return (
//             <div className="h-9 w-32 bg-secondary/20 animate-pulse rounded-md" />
//         );
//     }

//     return (
//         <ConnectButton.Custom>
//             {({
//                 account,
//                 chain,
//                 openAccountModal,
//                 openChainModal,
//                 openConnectModal,
//                 authenticationStatus,
//                 mounted: rainbowMounted,
//             }: any) => {
//                 const ready = rainbowMounted && authenticationStatus !== 'loading';
//                 const connected = ready && account && chain && (!authenticationStatus || authenticationStatus === 'authenticated');

//                 if (!connected) {
//                     return (
//                         <Button
//                             onClick={() => {
//                                 // Try to find the MetaMask connector directly
//                                 const mmConnector = connectors.find(c => 
//                                     c.id.toLowerCase().includes('metamask') || 
//                                     c.name.toLowerCase().includes('metamask')
//                                 );
//                                 if (mmConnector) {
//                                     connect({ connector: mmConnector });
//                                 } else {
//                                     // Fallback to injected if metamask specific is not found
//                                     const injectedConnector = connectors.find(c => c.id === 'injected');
//                                     if (injectedConnector) {
//                                         connect({ connector: injectedConnector });
//                                     } else {
//                                         openConnectModal();
//                                     }
//                                 }
//                             }}
//                             className="bg-blue-600 hover:bg-blue-700 text-white rounded-[6px] h-9 px-4 text-[14px] font-semibold transition-colors"
//                         >
//                             Connect Wallet
//                         </Button>
//                     );
//                 }

//                 if (chain.unsupported) {
//                     return (
//                         <Button onClick={openChainModal} variant="destructive" size="sm" className="h-9 px-4">
//                             Wrong network
//                         </Button>
//                     );
//                 }

//                 return (
//                     <div className="flex items-center gap-3">
//                         <Button
//                             onClick={openChainModal}
//                             variant="ghost"
//                             className="flex items-center gap-2 px-2 h-9 hover:bg-[#1c1f26] text-foreground"
//                         >
//                             {chain.hasIcon && (
//                                 <div className="w-5 h-5 rounded-full overflow-hidden bg-white/10 flex items-center justify-center">
//                                     {chain.iconUrl && (
//                                         <img
//                                             alt={chain.name ?? 'Chain icon'}
//                                             src={chain.iconUrl}
//                                             className="w-full h-full object-cover"
//                                         />
//                                     )}
//                                 </div>
//                             )}
//                             <span className="hidden sm:inline text-[13px] font-medium">{chain.name}</span>
//                         </Button>

//                         <Button
//                             onClick={openAccountModal}
//                             variant="ghost"
//                             className="flex items-center gap-2 px-3 h-9 bg-[#1c1f26] border border-[#2a2d35] hover:bg-[#252830] rounded-lg text-foreground transition-colors"
//                         >
//                             <span className="text-[13px] font-medium text-blue-400">
//                                 {account.displayName}
//                                 {account.displayBalance ? ` (${account.displayBalance})` : ''}
//                             </span>
//                         </Button>
//                     </div>
//                 );
//             }}
//         </ConnectButton.Custom>
//     );
// }
