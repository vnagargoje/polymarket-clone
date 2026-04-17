'use client';

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Search, X, TrendingUp, Zap, History } from 'lucide-react';
import { Input } from '~/components/ui/input';
import { useStore } from '~/stores/useStore';
import { cn } from '~/utils/utils';

interface SearchEvent {
    id: string;
    title: string;
    image?: string;
    slug: string;
    markets?: any[];
}

interface SearchProfile {
    id: string;
    username: string;
    name: string;
    avatar?: string;
}

const parseData = (data: any) => {
    if (!data) return [];
    if (typeof data === 'string') {
        try {
            return JSON.parse(data);
        } catch (e) {
            return [];
        }
    }
    return data;
};

export function SearchBar() {
    const {
        filter,
        setFilter,
        recentSearches,
        addRecentSearch,
        removeRecentSearch
    } = useStore();

    const [searchValue, setSearchValue] = useState(filter.search || '');
    const [isFocused, setIsFocused] = useState(false);
    const [activeTab, setActiveTab] = useState<'events' | 'profiles'>('events');
    const [events, setEvents] = useState<SearchEvent[]>([]);
    const [profiles, setProfiles] = useState<SearchProfile[]>([]);
    const [loading, setLoading] = useState(false);

    const wrapperRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsFocused(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!searchValue.trim()) {
            setEvents([]);
            setProfiles([]);
            setLoading(false);
            setFilter('search', '');
            return;
        }

        const timeoutId = setTimeout(async () => {
            setLoading(true);
            setFilter('search', searchValue);
            try {
                // Use our local search proxy to avoid CORS/Geo-blocking
                const res = await fetch(`/api/search?q=${encodeURIComponent(searchValue)}`);
                if (!res.ok) throw new Error('Network response was not ok');
                const data = await res.json();

                // Polymarket Search API result structure: { events: [], profiles: [] }
                if (data.events) {
                    setEvents(data.events);
                } else {
                    setEvents([]);
                }

                if (data.profiles) {
                    setProfiles(data.profiles);
                } else {
                    setProfiles([]);
                }
            } catch (err) {
                console.error("Search API error", err);
                setEvents([]);
                setProfiles([]);
            } finally {
                setLoading(false);
            }
        }, 300);

        return () => clearTimeout(timeoutId);
    }, [searchValue, setFilter]);

    const navigateToEvent = (event: SearchEvent) => {
        setIsFocused(false);
        addRecentSearch(event);
        navigate(`/event/${event.slug || event.id}`);
    };

    const handleRemoveFromRecent = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        removeRecentSearch(id);
    };

    const handleClear = () => {
        setSearchValue('');
        setIsFocused(true);
    };

    const showDropdown = isFocused;
    const isSearchEmpty = searchValue.trim().length === 0;

    return (
        <div className="flex-1 max-w-xl group/search">
            <div className="relative" ref={wrapperRef}>
                <div className={cn(
                    "relative flex items-center transition-all duration-300 rounded-2xl border bg-[#1a1c22] overflow-hidden",
                    isFocused ? "border-surge-purple ring-4 ring-surge-purple/10 shadow-[0_0_20px_rgba(124,58,237,0.1)]" : "border-border/40 hover:border-border/60"
                )}>
                    <Search className={cn(
                        "ml-4 h-4 w-4 transition-colors",
                        isFocused ? "text-surge-purple" : "text-muted-foreground"
                    )} />

                    <Input
                        type="text"
                        placeholder="Search polymarkets..."
                        className="w-full bg-transparent border-none focus-visible:ring-0 focus-visible:ring-offset-0 h-11 text-[14px] font-medium placeholder:text-muted-foreground/40 text-foreground outline-none"
                        value={searchValue}
                        onChange={(e) => setSearchValue(e.target.value)}
                        onFocus={() => setIsFocused(true)}
                    />

                    {searchValue && (
                        <button
                            onClick={handleClear}
                            className="mr-3 p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/5 transition-all"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}

                    {!searchValue && (
                        <div className="mr-4 flex items-center gap-1 opacity-40">
                            <span className="text-[10px] font-black border border-border/60 rounded px-1.5 py-0.5">⌘</span>
                            <span className="text-[10px] font-black border border-border/60 rounded px-1.5 py-0.5">K</span>
                        </div>
                    )}
                </div>

                {showDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-3 bg-[#111218] border border-border/50 rounded-2xl shadow-2xl overflow-hidden z-[100] animate-in fade-in slide-in-from-top-2 duration-300">
                        {loading && (
                            <div className="absolute top-2 right-4">
                                <div className="w-4 h-4 border-2 border-surge-purple border-t-transparent rounded-full animate-spin" />
                            </div>
                        )}

                        <div className="max-h-[70vh] overflow-y-auto overflow-x-hidden p-2 no-scrollbar">
                            {isSearchEmpty ? (
                                <div className="space-y-6 py-2 px-1">


                                    {/* Recent Section */}
                                    {recentSearches.length > 0 && (
                                        <div className="pt-2">
                                            <div className="px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Recent</div>
                                            <div className="space-y-1">
                                                {recentSearches.map((item) => (
                                                    <div
                                                        key={item.id}
                                                        onClick={() => navigateToEvent(item)}
                                                        className="flex items-center gap-3 px-3 py-2 hover:bg-white/[0.03] rounded-xl cursor-pointer transition-all group"
                                                    >
                                                        <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/5 flex items-center justify-center overflow-hidden shrink-0 group-hover:border-surge-purple/30 transition-all">
                                                            {item.image ? <img src={item.image} className="w-full h-full object-cover" alt="" /> : <History className="text-muted-foreground w-4 h-4" />}
                                                        </div>
                                                        <div className="flex-1 text-[14px] font-bold text-foreground/90 truncate group-hover:text-surge-blue transition-colors">{item.title}</div>
                                                        <button
                                                            onClick={(e) => handleRemoveFromRecent(e, item.id)}
                                                            className="p-1.5 rounded-lg text-muted-foreground/40 hover:text-surge-red hover:bg-surge-red/10 border border-transparent hover:border-surge-red/20 opacity-0 group-hover:opacity-100 transition-all"
                                                        >
                                                            <X className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-1">
                                    {events.length > 0 ? (
                                        <>
                                            {/* Top Result Elegant Style */}
                                            <div
                                                className="p-4 m-1 rounded-xl bg-gradient-to-br from-surge-purple/10 to-transparent border border-surge-purple/20 cursor-pointer group hover:border-surge-purple/40 transition-all mb-2"
                                                onClick={() => navigateToEvent(events[0])}
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div className="w-12 h-12 rounded-xl bg-surge-purple/20 flex items-center justify-center overflow-hidden shrink-0 border border-surge-purple/30">
                                                        {events[0].image ? <img src={events[0].image} className="w-full h-full object-cover" alt="" /> : <Zap className="text-surge-purple w-6 h-6" />}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className="text-[10px] font-black uppercase tracking-tighter bg-surge-purple/20 text-surge-purple px-2 py-0.5 rounded leading-none">Featured</span>
                                                        </div>
                                                        <h3 className="text-[15px] font-bold text-foreground leading-snug truncate">{events[0].title}</h3>
                                                        {events[0].markets?.[0] && (
                                                            <div className="flex items-center gap-2 mt-1.5 overflow-hidden no-scrollbar">
                                                                {parseData(events[0].markets?.[0]?.outcomes).slice(0, 3).map((outcome: string, i: number) => {
                                                                    const prices = parseData(events[0].markets?.[0]?.outcomePrices);
                                                                    return (
                                                                        <div key={i} className="flex items-center gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/5 border border-white/5">
                                                                            <span className="text-[11px] font-bold text-muted-foreground truncate max-w-[80px]">{outcome}</span>
                                                                            <span className="text-[11px] font-black text-foreground">{Math.round((prices[i] || 0) * 100)}%</span>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="w-8 h-8 rounded-full border border-surge-purple/30 flex items-center justify-center text-surge-purple opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0">
                                                        <TrendingUp className="w-4 h-4" />
                                                    </div>
                                                </div>
                                            </div>

                                            {/* List Results */}
                                            {events.slice(1).map(event => (
                                                <div
                                                    key={event.id}
                                                    onClick={() => navigateToEvent(event)}
                                                    className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03] rounded-xl cursor-pointer transition-all group"
                                                >
                                                    <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/5 flex items-center justify-center overflow-hidden shrink-0 group-hover:border-surge-purple/30 transition-all">
                                                        {event.image ? <img src={event.image} className="w-full h-full object-cover" alt="" /> : <TrendingUp className="text-muted-foreground w-4 h-4" />}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="text-[14px] font-bold text-foreground truncate group-hover:text-surge-blue transition-colors">{event.title}</div>
                                                        <div className="text-[11px] text-muted-foreground font-medium uppercase tracking-wider">
                                                            {(event.markets && event.markets[0]) ? `${Math.round(parseFloat(parseData(event.markets[0].outcomePrices)[0] || '0') * 100)}% Chance` : 'Active Market'}
                                                        </div>
                                                    </div>
                                                    <div className="text-surge-purple opacity-0 group-hover:opacity-100 transition-all">
                                                        <Zap size={14} className="fill-current" />
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    ) : !loading && <div className="p-12 text-center text-muted-foreground font-bold italic">No results found</div>}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
