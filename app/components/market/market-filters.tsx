'use client';

import { Button } from '~/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { useStore } from '~/stores/useStore';
import { ChevronDown, Filter } from 'lucide-react';
import { cn } from '~/utils/utils';

const CATEGORIES = ['All', 'Crypto', 'Politics', 'Sports', 'Business', 'Pop Culture'];
const SORTS = [
    { label: 'Volume (High to Low)', value: 'volume' },
    { label: 'Ending Soon', value: 'endDate' },
    { label: 'Newest', value: 'createdAt' },
];

export function MarketFilters() {
    const { filter, setFilter } = useStore();

    return (
        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between pb-6">
            <div className="flex items-center gap-2 overflow-x-auto pb-2 sm:pb-0 w-full sm:w-auto no-scrollbar">
                {CATEGORIES.map((cat) => (
                    <Button
                        key={cat}
                        variant={filter.category === (cat === 'All' ? null : cat) ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setFilter('category', cat === 'All' ? null : cat)}
                        className="rounded-full whitespace-nowrap"
                    >
                        {cat}
                    </Button>
                ))}
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" className="gap-2">
                            <Filter className="h-4 w-4" />
                            <span>Sort</span>
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[200px]">
                        <DropdownMenuLabel>Sort By</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {SORTS.map((sort) => (
                            <DropdownMenuItem
                                key={sort.value}
                                onClick={() => setFilter('sortBy', sort.value)}
                                className={cn(filter.sortBy === sort.value && "bg-accent text-accent-foreground")}
                            >
                                {sort.label}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </div>
    );
}
