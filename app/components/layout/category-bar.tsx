'use client';

import { useStore } from '~/stores/useStore';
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

// Icons mapping based on slug
const ICON_MAP: Record<string, any> = {
    'all': LayoutGrid,
    'politics': Zap,
    'crypto': Coins,
    'sports': Trophy,
    'pop-culture': Music,
    'business': Briefcase,
    'science': Microscope,
    'gaming': Zap,
    'mentions': TrendingUp,
    'elections': Zap,
    'finance': Briefcase,
    'tech': Zap,
};

export function CategoryBar() {
    const { filter, setFilter } = useStore();
    const navigate = useNavigate();
    const location = useLocation();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [categories, setCategories] = useState<{ label: string; slug: string }[]>([]);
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
                        {categories.map((cat) => {
                            const Icon = ICON_MAP[cat.slug] || LayoutGrid;
                            const isActive = (filter.category === null && cat.slug === '') || (filter.category === cat.slug);

                            return (
                                <button
                                    key={cat.slug || 'all'}
                                    onClick={() => {
                                        setFilter('category', cat.slug || null);
                                        setFilter('timeFilter', null);
                                        setFilter('assetFilter', null);
                                        if (location.pathname !== '/') {
                                            navigate('/');
                                        }
                                    }}
                                    className={cn(
                                        "group flex items-center gap-2.5 px-4 py-2 rounded-xl whitespace-nowrap transition-all duration-300 text-[13px] font-bold border",
                                        isActive
                                            ? "bg-surge-purple/10 text-surge-purple border-surge-purple/40 shadow-[0_0_12px_rgba(124,58,237,0.1)]"
                                            : "bg-white/[0.02] text-muted-foreground border-white/[0.05] hover:bg-white/[0.06] hover:text-foreground hover:border-white/[0.1]"
                                    )}
                                >
                                    <Icon className={cn(
                                        "w-4 h-4 transition-colors",
                                        isActive ? "text-surge-purple" : "text-muted-foreground/50 group-hover:text-foreground"
                                    )} />
                                    {cat.label}
                                    {isActive && (
                                        <div className="w-1.5 h-1.5 rounded-full bg-surge-purple shadow-[0_0_8px_rgba(124,58,237,0.8)]" />
                                    )}
                                </button>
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
