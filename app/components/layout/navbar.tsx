'use client';

import { Link } from 'react-router';
import { Search, Info, Menu } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { SearchBar } from './search-bar';
import { useStore } from '~/stores/useStore';

export function Navbar() {
    const { filter, setFilter } = useStore();

    return (
        <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background">
            {/* Top Row: Logo, Search, Auth */}
            <div className="container max-w-screen-xl mx-auto flex h-14 items-center px-4 md:px-6 lg:px-8 gap-4">
                <Link to="/" className="flex items-center gap-2 mr-4">
                    <span className="text-xl font-semibold tracking-tight text-foreground flex items-center gap-2">
                        {/* Polymarket Logo - Stylized 'P' / Cube outline */}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                            <path d="M12 2L2 7l10 5 10-5-10-5zm0 9l2.5-1.25L12 8.5l-2.5 1.25L12 11zm0 2.5l-5-2.5-5 2.5L12 22l10-8.5-5-2.5-5 2.5z" />
                        </svg>
                        Polymarket
                    </span>
                </Link>

                <SearchBar />

                <div className="flex items-center gap-4 ml-auto text-[14px] font-medium text-muted-foreground">
                    <Link to="#" className="flex items-center gap-1.5 hover:text-foreground transition-colors hidden md:flex text-blue-500 hover:text-blue-400">
                        <Info className="w-4 h-4" />
                        How it works
                    </Link>

                    <div className="h-4 w-[1px] bg-border/40 mx-2 hidden md:block"></div>

                    <div className="flex items-center gap-2">
                        <Button variant="ghost" className="text-foreground hover:bg-transparent hover:text-blue-500 transition-colors px-2 h-auto text-[14px] font-medium">Log In</Button>
                        <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-md h-9 px-5 text-[14px] font-semibold transition-colors">Sign Up</Button>
                    </div>

                    <Button variant="ghost" size="icon" className="md:hidden">
                        <Menu className="w-5 h-5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="hidden md:flex text-muted-foreground hover:text-foreground">
                        <Menu className="w-5 h-5" />
                    </Button>
                </div>
            </div>

            {/* Bottom Row: Categories */}
            <div className="border-t border-border/30">
                <div className="container max-w-screen-xl mx-auto flex items-center h-10 px-4 md:px-6 lg:px-8 overflow-x-auto no-scrollbar gap-6 text-[13px] text-muted-foreground font-medium">
                    <button
                        onClick={() => setFilter('category', '')}
                        className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${!filter.category ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        <span className="text-blue-500">↗</span> Trending
                    </button>
                    <button
                        onClick={() => setFilter('category', 'politics')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'politics' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Politics
                    </button>
                    <button
                        onClick={() => setFilter('category', 'crypto')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'crypto' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Crypto
                    </button>
                    <button
                        onClick={() => setFilter('category', 'sports')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'sports' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Sports
                    </button>
                    <button
                        onClick={() => setFilter('category', 'pop-culture')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'pop-culture' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Culture
                    </button>
                    <button
                        onClick={() => setFilter('category', 'finance')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'finance' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Finance
                    </button>
                    <button
                        onClick={() => setFilter('category', 'climate-science')}
                        className={`whitespace-nowrap transition-colors ${filter.category === 'climate-science' ? 'text-foreground' : 'hover:text-foreground'}`}
                    >
                        Science
                    </button>
                </div>
            </div>
        </header>
    );
}
