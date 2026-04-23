'use client';

import { cn } from '~/utils/utils';
import {
    LayoutGrid,
    TrendingUp,
    Microscope,
    Music,
    Trophy,
    Coins,
    Zap,
    Briefcase,
    Loader2,
    ChevronLeft,
    ChevronRight,
    Search
} from 'lucide-react';
import { useRef, useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { getCategories } from '~/services/api/markets';

export function CategoryBar() {
    const navigate = useNavigate();
    const location = useLocation();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [categories, setCategories] = useState<{ label: string; slug: string; image?: string }[]>([]);
    const [loading, setLoading] = useState(true);
    const [showLeftShadow, setShowLeftShadow] = useState(false);
    const [showRightShadow, setShowRightShadow] = useState(true);

    const scrollCategories = (direction: 'left' | 'right') => {
        if (!scrollRef.current) return;
        const scrollAmount = 300;
        scrollRef.current.scrollBy({
            left: direction === 'left' ? -scrollAmount : scrollAmount,
            behavior: 'smooth'
        });
    };

    useEffect(() => {
        const fetchCats = async () => {
            try {
                const data = await getCategories();
                // Ensure 'All' is at the start if not provided
                if (!data.find(c => c.slug === '')) {
                    setCategories([{ label: 'All', slug: '' }, ...data]);
                } else {
                    setCategories(data);
                }
            } catch (err) {
                console.error('Failed to fetch categories', err);
            } finally {
                setLoading(false);
            }
        };
        fetchCats();
    }, []);

    const handleScroll = () => {
        if (!scrollRef.current) return;
        const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
        setShowLeftShadow(scrollLeft > 10);
        setShowRightShadow(scrollLeft < scrollWidth - clientWidth - 10);
    };

    useEffect(() => {
        handleScroll();
        window.addEventListener('resize', handleScroll);
        return () => window.removeEventListener('resize', handleScroll);
    }, [categories]);

    if (loading) {
        return (
            <div className="w-full border-b border-border/20 bg-[#0d0e12]/80 backdrop-blur-sm z-30 sticky top-[64px] h-[58px] flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-surge-purple animate-spin" />
            </div>
        );
    }

    return (
        <div className="relative w-full border-b border-border/20 bg-[#0d0e12]/95 backdrop-blur-md z-30 sticky top-[64px]">
            <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8">
                <div className="relative flex items-center">
                    {/* Left Scroll Button & Shadow */}
                    <div className={cn(
                        "absolute left-0 top-0 bottom-0 h-full flex items-center z-20 transition-opacity duration-300",
                        showLeftShadow ? "opacity-100" : "opacity-0 pointer-events-none"
                    )}>
                        <div className="absolute inset-0 w-24 bg-gradient-to-r from-[#0d0e12] to-transparent pointer-events-none" />
                        <button
                            onClick={() => scrollCategories('left')}
                            className="relative p-1.5 rounded-md bg-white/5 border border-white/10 text-muted-foreground hover:bg-white/10 hover:text-foreground transition-all shadow-xl backdrop-blur-sm"
                        >
                            <ChevronLeft size={16} />
                        </button>
                    </div>

                    {/* Categories Wrapper */}
                    <div
                        ref={scrollRef}
                        onScroll={handleScroll}
                        className="flex items-center gap-2 py-3.5 overflow-x-auto no-scrollbar scroll-smooth relative"
                    >
                        {categories.map((cat, idx) => {
                            // Derive active state from URL path — URL is source of truth
                            const urlCategory = location.pathname.split('/').filter(Boolean)[0] || '';
                            const isActive = urlCategory === cat.slug || (urlCategory === '' && cat.slug === '');
                            const isTrending = cat.label.toLowerCase() === 'trending' || (idx === 0 && cat.slug === '');

                            return (
                                <div key={cat.slug || idx} className="flex items-center">
                                    <button
                                        onClick={() => {
                                            navigate(cat.slug ? `/${cat.slug}` : '/');
                                        }}
                                        className={cn(
                                            "group flex items-center gap-1.5 px-3 py-1.5 rounded-lg whitespace-nowrap transition-all duration-200 text-[14px] font-medium",
                                            isActive
                                                ? "text-foreground"
                                                : "text-muted-foreground hover:text-foreground"
                                        )}
                                    >
                                        {isTrending && (
                                            <TrendingUp size={14} className={cn(
                                                "transition-colors",
                                                isActive ? "text-surge-purple" : "text-muted-foreground/50 group-hover:text-foreground"
                                            )} />
                                        )}
                                        {cat.label}
                                    </button>
                                    
                                    {/* Separator after Trending item like in Polymarket */}
                                    {idx === 0 && (
                                        <div className="w-[1px] h-4 bg-white/10 mx-2" />
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Right Scroll Button & Shadow */}
                    <div className={cn(
                        "absolute right-0 top-0 bottom-0 h-full flex items-center z-20 transition-opacity duration-300",
                        showRightShadow ? "opacity-100" : "opacity-0 pointer-events-none"
                    )}>
                        <div className="absolute inset-0 w-24 bg-gradient-to-l from-[#0d0e12] to-transparent pointer-events-none" />
                        <button
                            onClick={() => scrollCategories('right')}
                            className="relative p-1.5 rounded-md bg-white/5 border border-white/10 text-muted-foreground hover:bg-white/10 hover:text-foreground transition-all shadow-xl backdrop-blur-sm"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
