'use client';

import { useQuery } from '@tanstack/react-query';
import { getCategories } from '~/services/api/markets';
import { Link, useNavigate, useLocation } from 'react-router';
import { Info, Menu, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, useRef, useEffect, useCallback } from 'react';
import { Button } from '~/components/ui/button';
import { SearchBar } from './search-bar';
import { AuthModal } from '~/components/auth/auth-modal';
import { useStore } from '~/stores/useStore';

export function Navbar() {
    const { filter, setFilter } = useStore();
    const [isAuthOpen, setIsAuthOpen] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const { data: categories } = useQuery({
        queryKey: ['categories'],
        queryFn: getCategories,
        staleTime: 1000 * 60 * 30, // 30 mins
    });

    const updateScrollState = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        updateScrollState();
        el.addEventListener('scroll', updateScrollState, { passive: true });
        const ro = new ResizeObserver(updateScrollState);
        ro.observe(el);
        return () => {
            el.removeEventListener('scroll', updateScrollState);
            ro.disconnect();
        };
    }, [categories, updateScrollState]);

    const scrollBy = (dir: 'left' | 'right') => {
        scrollRef.current?.scrollBy({ left: dir === 'right' ? 200 : -200, behavior: 'smooth' });
    };

    // When category is clicked: set filter + navigate to home if not already there
    const handleCategoryClick = (slug: string) => {
        setFilter('category', slug);
        if (location.pathname !== '/') {
            navigate('/');
        }
    };

    return (
        <>
            <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-[#121418]">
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
                            <Button onClick={() => setIsAuthOpen(true)} variant="ghost" className="text-foreground hover:bg-transparent hover:text-blue-500 transition-colors px-2 h-auto text-[14px] font-medium">Log In</Button>
                            <Button onClick={() => setIsAuthOpen(true)} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-[6px] h-9 px-5 text-[14px] font-semibold transition-colors">Sign Up</Button>
                        </div>

                        <Button variant="ghost" size="icon" className="md:hidden">
                            <Menu className="w-5 h-5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="hidden md:flex text-muted-foreground hover:text-foreground">
                            <Menu className="w-5 h-5" />
                        </Button>
                    </div>
                </div>

                {/* Bottom Row: Categories with scroll arrows */}
                <div className="border-t border-border/30">
                    <div className="container max-w-screen-xl mx-auto relative">
                        {/* Left fade + arrow — inside container bounds */}
                        {canScrollLeft && (
                            <button
                                onClick={() => scrollBy('left')}
                                className="absolute left-0 top-0 h-full z-10 flex items-center pl-1 pr-4 bg-gradient-to-r from-[#121418] via-[#121418]/80 to-transparent"
                                aria-label="Scroll categories left"
                            >
                                <ChevronLeft className="w-4 h-4 text-muted-foreground hover:text-foreground transition-colors" />
                            </button>
                        )}

                        {/* Right fade + arrow — inside container bounds */}
                        {canScrollRight && (
                            <button
                                onClick={() => scrollBy('right')}
                                className="absolute right-0 top-0 h-full z-10 flex items-center pr-1 pl-4 bg-gradient-to-l from-[#121418] via-[#121418]/80 to-transparent"
                                aria-label="Scroll categories right"
                            >
                                <ChevronRight className="w-4 h-4 text-muted-foreground hover:text-foreground transition-colors" />
                            </button>
                        )}

                        <div
                            ref={scrollRef}
                            className="flex items-center h-10 px-4 md:px-6 lg:px-8 overflow-x-auto no-scrollbar gap-6 text-[13px] text-muted-foreground font-medium"
                        >
                            {(categories && categories.length > 0) ? (
                                categories.map((cat) => {
                                    const isActive = filter.category === cat.slug;
                                    const isTrending = cat.slug === '';
                                    return (
                                        <button
                                            key={cat.slug || 'trending'}
                                            onClick={() => handleCategoryClick(cat.slug)}
                                            className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${(isActive && !isTrending) || (!filter.category && isTrending)
                                                ? 'text-foreground'
                                                : 'hover:text-foreground'
                                                }`}
                                        >
                                            {isTrending && <span className="text-blue-500">↗</span>} {cat.label}
                                        </button>
                                    );
                                })
                            ) : (
                                <div className="animate-pulse flex gap-6">
                                    {[...Array(12)].map((_, i) => (
                                        <div key={i} className="h-4 bg-border/40 rounded w-16"></div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </header>
            <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
        </>
    );
}
