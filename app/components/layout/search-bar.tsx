'use client';

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Search, X, TrendingUp } from 'lucide-react';
import { Input } from '~/components/ui/input';
import { useStore } from '~/stores/useStore';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '~/components/ui/tabs';

// Define the shape of search results based on Gamma API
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

export function SearchBar() {
    const { filter, setFilter } = useStore();
    const [searchValue, setSearchValue] = useState(filter.search || '');
    const [isFocused, setIsFocused] = useState(false);
    const [activeTab, setActiveTab] = useState<'events' | 'profiles'>('events');
    const [events, setEvents] = useState<SearchEvent[]>([]);
    const [profiles, setProfiles] = useState<SearchProfile[]>([]);
    const [loading, setLoading] = useState(false);

    const wrapperRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    // Handle outside click to close dropdown
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsFocused(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Fetch from Polymarket Gamma API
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
                // Using the exact Polymarket Search API as observed
                const res = await fetch(`https://gamma-api.polymarket.com/search-v2?q=${encodeURIComponent(searchValue)}&optimized=true&limit_per_type=6&type=events&search_tags=true&search_profiles=true&cache=true`);
                if (!res.ok) throw new Error('Network response was not ok');
                const data = await res.json();

                if (data.events) {
                    setEvents(data.events);
                }
                if (data.profiles) {
                    setProfiles(data.profiles);
                }
            } catch (err) {
                console.error("Search API error", err);
            } finally {
                setLoading(false);
            }
        }, 300); // 300ms debounce

        return () => clearTimeout(timeoutId);
    }, [searchValue, setFilter]);

    const handleClear = () => {
        setSearchValue('');
        setIsFocused(true); // Keep focus when clearing
    };

    const navigateToEvent = (eventId: string) => {
        setIsFocused(false);
        navigate(`/market/${eventId}`);
    };

    const showDropdown = isFocused && searchValue.trim().length > 0;

    return (
        <div className="flex-1 max-w-xl">
            <div className="relative group" ref={wrapperRef}>
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground group-focus-within:text-foreground transition-colors z-10" />

                <Input
                    type="text"
                    placeholder="Search polymarkets..."
                    className="w-full bg-secondary/30 border-secondary/30 focus:border-border focus:bg-background focus-visible:ring-0 pl-10 pr-8 h-10 text-sm rounded-lg placeholder:text-muted-foreground/50 transition-all relative z-10"
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    onFocus={() => setIsFocused(true)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            setIsFocused(false);
                            // Navigate to search results page? We might not have one locally, but this matches enter behavior
                        } else if (e.key === 'Escape') {
                            setIsFocused(false);
                        }
                    }}
                />

                {searchValue ? (
                    <button
                        onClick={handleClear}
                        className="absolute right-3 top-2.5 z-10 text-muted-foreground hover:text-foreground transition-colors p-0.5 rounded-sm hover:bg-secondary"
                    >
                        <X className="h-4 w-4" />
                        <span className="sr-only">Clear search</span>
                    </button>
                ) : (
                    <div className="absolute right-3 top-2.5 z-10 text-xs text-muted-foreground/60 border border-muted-foreground/20 rounded px-1.5 py-0.5 pointer-events-none">/</div>
                )}

                {/* Search Results Dropdown */}
                {showDropdown && (
                    <div className="absolute top-full left-0 right-0 mt-2 bg-[#1C1C1E] border border-border/40 rounded-xl shadow-2xl overflow-hidden z-50 text-white">
                        <Tabs defaultValue="events" value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="w-full">
                            <div className="px-4 pt-3 border-b border-white/10">
                                <TabsList className="bg-transparent h-auto p-0 flex gap-4 w-full">
                                    <TabsTrigger
                                        value="events"
                                        className="rounded-none bg-transparent p-0 pb-2 border-b-2 border-transparent data-[state=active]:border-white data-[state=active]:bg-transparent data-[state=active]:text-white text-muted-foreground hover:text-white/80 transition-colors"
                                    >
                                        Markets
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="profiles"
                                        className="rounded-none bg-transparent p-0 pb-2 border-b-2 border-transparent data-[state=active]:border-white data-[state=active]:bg-transparent data-[state=active]:text-white text-muted-foreground hover:text-white/80 transition-colors"
                                    >
                                        Profiles
                                    </TabsTrigger>
                                </TabsList>
                            </div>

                            <div className="max-h-[60vh] overflow-y-auto no-scrollbar py-2">
                                <TabsContent value="events" className="m-0 border-none outline-none">
                                    {loading ? (
                                        <div className="p-4 text-center text-sm text-muted-foreground">Searching...</div>
                                    ) : events.length > 0 ? (
                                        <div className="flex flex-col">
                                            {/* Featured Top Result */}
                                            {events[0] && (
                                                <div
                                                    className="p-4 mx-2 rounded-lg bg-amber-50 dark:bg-[#2C271C] border border-amber-200/20 cursor-pointer group hover:opacity-90 transition-opacity mb-2"
                                                    onClick={() => navigateToEvent(events[0].id)}
                                                >
                                                    <div className="flex items-start gap-3">
                                                        {events[0].image ? (
                                                            <img src={events[0].image} alt="" className="w-10 h-10 rounded-md object-cover bg-white/5" />
                                                        ) : (
                                                            <div className="w-10 h-10 rounded-md bg-amber-500/20 flex items-center justify-center">
                                                                <TrendingUp className="w-5 h-5 text-amber-500" />
                                                            </div>
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <h3 className="text-[15px] font-semibold text-amber-900 dark:text-amber-100 leading-tight mb-1">{events[0].title}</h3>
                                                            {events[0].markets && events[0].markets.length > 0 && events[0].markets[0].outcomes && (
                                                                <div className="flex items-center gap-2 text-xs font-medium dark:text-amber-200/80">
                                                                    <span>
                                                                        {events[0].markets[0].outcomes.find((o: any) => o === 'Yes') ? (
                                                                            `${Math.round(parseFloat(events[0].markets[0].outcomePrices[events[0].markets[0].outcomes.indexOf('Yes')]) * 100)}% chance`
                                                                        ) : events[0].markets[0].groupItemTitle || ''}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-500/20 transition-colors">
                                                            <span className="text-amber-600 dark:text-amber-400 text-xs font-black">→</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Other Results Rows */}
                                            {events.slice(1).map(event => (
                                                <div
                                                    key={event.id}
                                                    className="flex items-center gap-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition-colors"
                                                    onClick={() => navigateToEvent(event.id)}
                                                >
                                                    {event.image ? (
                                                        <img src={event.image} alt="" className="w-8 h-8 rounded shrink-0 object-cover bg-white/5" />
                                                    ) : (
                                                        <div className="w-8 h-8 rounded bg-white/10 flex items-center justify-center shrink-0">
                                                            <TrendingUp className="w-4 h-4 text-white/50" />
                                                        </div>
                                                    )}
                                                    <div className="flex-1 min-w-0 pr-4">
                                                        <div className="text-[14px] font-medium text-white truncate">{event.title}</div>
                                                    </div>
                                                    {event.markets && event.markets.length > 0 && event.markets[0].outcomes && (
                                                        <div className="text-[14px] font-bold text-white shrink-0">
                                                            {event.markets[0].outcomes.includes('Yes') ? (
                                                                `${Math.round(parseFloat(event.markets[0].outcomePrices[event.markets[0].outcomes.indexOf('Yes')]) * 100)}%`
                                                            ) : 'Trade'}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}

                                            <button
                                                className="w-full text-left px-4 py-3 mt-1 text-sm text-blue-400 hover:text-blue-300 hover:bg-white/5 transition-colors font-medium border-t border-white/10"
                                                onClick={() => {
                                                    setIsFocused(false);
                                                    setFilter('search', searchValue);
                                                }}
                                            >
                                                See all results →
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="p-8 text-center text-sm text-muted-foreground">
                                            No markets found for "{searchValue}"
                                        </div>
                                    )}
                                </TabsContent>

                                <TabsContent value="profiles" className="m-0 border-none outline-none">
                                    {loading ? (
                                        <div className="p-4 text-center text-sm text-muted-foreground">Searching...</div>
                                    ) : profiles.length > 0 ? (
                                        <div className="flex flex-col pb-2">
                                            {profiles.map(profile => (
                                                <div
                                                    key={profile.id}
                                                    className="flex items-center gap-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition-colors"
                                                // On realistic app we would route to profile
                                                >
                                                    {profile.avatar ? (
                                                        <img src={profile.avatar} alt="" className="w-8 h-8 rounded-full shrink-0 object-cover bg-white/5" />
                                                    ) : (
                                                        <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center shrink-0">
                                                            <span className="text-blue-400 text-xs font-bold">{profile.name?.charAt(0) || profile.username?.charAt(0) || '?'}</span>
                                                        </div>
                                                    )}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="text-[14px] font-medium text-white truncate">{profile.name || profile.username}</div>
                                                        <div className="text-xs text-muted-foreground truncate">@{profile.username}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="p-8 text-center text-sm text-muted-foreground">
                                            No profiles found for "{searchValue}"
                                        </div>
                                    )}
                                </TabsContent>
                            </div>
                        </Tabs>
                    </div>
                )}
            </div>
        </div>
    );
}
