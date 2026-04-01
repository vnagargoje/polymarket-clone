'use client';

import { Link, useLocation } from 'react-router';
import { LayoutGrid, Briefcase, Bell } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useAccount } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { Button } from '~/components/ui/button';
import { useStore } from '~/stores/useStore';
import { WalletPill } from './wallet-pill';
import { SearchBar } from './search-bar';
import { UserDropdown } from './user-dropdown';
import { cn } from '~/utils/utils';

export function Navbar() {
    const { user, filter, setFilter } = useStore();
    const { isConnected } = useAccount();
    const { openConnectModal } = useConnectModal();
    const [mounted, setMounted] = useState(false);
    const location = useLocation();

    useEffect(() => {
        setMounted(true);
    }, []);

    const activeTab = location.pathname === '/portfolio' ? 'portfolio' : 'polls';

    return (
        <header className="sticky top-0 z-50 w-full border-b border-border/30 bg-[#0d0e12] backdrop-blur-md">
            <div className="container max-w-screen-xl mx-auto flex h-16 items-center px-4 md:px-6 lg:px-8 gap-8">

                {/* Logo Section */}
                <Link to="/" className="flex items-center gap-2 group">
                    <div className="relative flex items-center justify-center w-10 h-10 rounded-xl overflow-hidden shadow-lg shadow-surge-purple/10 transition-transform group-hover:scale-105">
                        <img
                            src="/favicon.png"
                            alt="Surge Logo"
                            className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 rounded-xl animate-pulse-slow bg-surge-purple/5 blur-sm" />
                    </div>
                    <span className="text-[20px] font-black tracking-tight text-foreground uppercase">
                        SURGE
                    </span>
                </Link>

                {/* Navigation Tabs */}
                <nav className="flex items-center gap-1 bg-[#1a1c22] border border-border/50 rounded-xl p-1">
                    <Link to="/">
                        <Button
                            variant={activeTab === 'polls' ? 'default' : 'ghost'}
                            size="sm"
                            className={cn(
                                "rounded-lg gap-2 h-9 px-4 text-[13px] font-bold transition-all",
                                activeTab === 'polls' ? "bg-[#312e81]/30 text-surge-blue border border-surge-blue/20" : "text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <LayoutGrid className="w-4 h-4" />
                            Polls
                            <div className="w-1.5 h-1.5 rounded-full bg-surge-red shadow-sm shadow-surge-red/40" />
                        </Button>
                    </Link>
                    <Link to="/portfolio">
                        <Button
                            variant={activeTab === 'portfolio' ? 'default' : 'ghost'}
                            size="sm"
                            className={cn(
                                "rounded-lg gap-2 h-9 px-4 text-[13px] font-bold transition-all",
                                activeTab === 'portfolio' ? "bg-[#312e81]/30 text-surge-blue border border-surge-blue/20" : "text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <Briefcase className="w-4 h-4" />
                            Portfolio
                        </Button>
                    </Link>
                </nav>

                {/* Search Bar - Integrated styling */}
                <div className="flex-1 max-w-lg hidden lg:block">
                    <SearchBar />
                </div>

                {/* Right Actions - Logic for Login/Signup Transition */}
                <div className="flex items-center gap-3 ml-auto">
                    {mounted && isConnected ? (
                        <>
                            <WalletPill />

                            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground relative">
                                <Bell className="w-5 h-5" />
                                <div className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-surge-red" />
                            </Button>

                            <UserDropdown />
                        </>
                    ) : mounted ? (
                        <div className="flex items-center gap-2">
                            <Button
                                variant="ghost"
                                className="text-foreground font-bold hover:bg-white/5 h-10 px-4"
                                onClick={openConnectModal}
                            >
                                Log in
                            </Button>
                            <Button
                                className="bg-surge-purple hover:bg-surge-purple/90 text-white rounded-lg h-10 px-6 font-bold shadow-lg shadow-surge-purple/20 transition-all"
                                onClick={openConnectModal}
                            >
                                Sign up
                            </Button>
                        </div>
                    ) : (
                        <div className="h-10 w-24 bg-muted/20 animate-pulse rounded-lg" />
                    )}
                </div>
            </div>
        </header>
    );
}
