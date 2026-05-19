import { useMarketQuery, useMarketOutcomesQuery, useOHLCQuery, useCryptoPriceQuery, useCryptoPriceHistoryQuery } from '~/hooks/queries/markets';
import { usePositionsQuery } from '~/hooks/queries/portfolio';
import { useAccount } from 'wagmi';
// date-fns format no longer needed — using formatET from utils
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router';
import Icon from '@mdi/react';
import { mdiCheckboxMarkedOutline } from '@mdi/js';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { MarketPageSkeleton } from '~/components/skeleton/market-page-skeleton';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { AlertCircle, TrendingUp, ChevronDown, Info, Activity as ActivityIcon, ChevronLeft, Minus, Plus } from 'lucide-react';
import { cn, formatCurrency, formatPercent, formatET, formatCent, getRoundedPair, getUserTrades, saveLocalTrade, getLocalTrades, type UserTrade } from '~/utils/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { MultiOutcomeChart, OUTCOME_COLORS } from '~/components/market/multi-outcome-chart';
import type { OutcomeSeries, ChartInterval } from '~/components/market/multi-outcome-chart';
import { OrderBook } from '~/components/market/order-book';
import { useRealTimePrices } from '~/hooks/use-real-time-prices';
import { useStore } from '~/stores/useStore';
import { useTrading } from '~/hooks/use-trading';
import { DepositModal } from '~/components/Modals/DepositModal';
import { TermsModal } from '~/components/Modals/TermsModal';
import { toast } from '~/hooks/use-toast';
import { CommentSection } from '~/components/market/comment-section';
import { ChartHeader, type ChartTab } from '~/components/market/chart-header';
import { MarketHeaderV2 } from '~/components/market/market-header-v2';
import { PriceChart } from '~/components/market/price-chart';
import { UserActivityChart } from '~/components/market/user-activity-chart';
import { getUnderlyingAsset, extractTargetPrice } from '~/utils/asset-utils';
import { YourPositions } from '~/components/market/your-positions';
import { RelatedMarkets } from '~/components/market/related-markets';
import { RecurringMarketView } from '~/components/market/recurring-market-view';
import { MarketOutcomeCard } from '~/components/market/market-outcome-card';
import { isRecurringMarket, getMarketOutcomeLabels } from '~/utils/market-utils';
import { useBinanceWsPrice } from '~/hooks/use-binance-ws-price';
import { getMarkets } from '~/services/api/markets';
import { isOnboardingRequired, isDepositRequired } from '~/services/trading/guards';

function parseRecurringDurationFromTitle(title: string) {
    // Parse actual slot duration from time range: "5:30AM-5:35AM" → 5 min
    const timeMatch = title.match(/(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i);
    if (timeMatch) {
        function toMinutes(time: string, ampm: string) {
            const [h, m] = time.split(':').map(Number);
            let hours = h;
            if (ampm.toUpperCase() === 'PM' && h !== 12) hours += 12;
            if (ampm.toUpperCase() === 'AM' && h === 12) hours = 0;
            return hours * 60 + m;
        }
        const startMin = toMinutes(timeMatch[1], timeMatch[2]);
        let endMin = toMinutes(timeMatch[3], timeMatch[4]);
        if (endMin <= startMin) endMin += 24 * 60;
        return endMin - startMin;
    }
    // Fallback: check for "5 Minutes", "15 Minutes", "1 Day" style
    const lower = title.toLowerCase();
    const minMatch = lower.match(/(\d+)\s*min/);
    if (minMatch?.[1]) return Number(minMatch[1]);
    if (/1\s*day|24\s*hour/.test(lower)) return 1440;
    if (/4\s*hour/.test(lower)) return 240;
    if (/hourly|1\s*hour/.test(lower)) return 60;
    return 5;
}

function normaliseDurationBucket(minutes: number): number {
    if (minutes <= 7) return 5;
    if (minutes <= 30) return 15;
    if (minutes <= 90) return 60;
    if (minutes <= 300) return 240;
    return 1440;
}

function getDurationFromDates(startDate?: string, endDate?: string) {
    if (!startDate || !endDate) return null;
    const startMs = new Date(startDate).getTime();
    const endMs = new Date(endDate).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
    return Math.round((endMs - startMs) / 60000);
}

function resolveWindowBounds(startDate: string | undefined, endDate: string | undefined, fallbackMinutes: number, createdAt?: string) {
    // Anchor fallback "now" to createdAt or a fixed reference if available to avoid 
    // query key churn on every market object refetch.
    const nowMs = createdAt ? new Date(createdAt).getTime() : Date.now();
    const startMs = startDate ? new Date(startDate).getTime() : NaN;
    const endMs = endDate ? new Date(endDate).getTime() : NaN;

    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        // Trust API dates directly — they are the authoritative slot bounds
        return { startMs, endMs };
    }

    if (Number.isFinite(startMs)) {
        return {
            startMs,
            endMs: startMs + fallbackMinutes * 60 * 1000,
        };
    }

    if (Number.isFinite(endMs)) {
        return {
            startMs: endMs - fallbackMinutes * 60 * 1000,
            endMs,
        };
    }

    return {
        startMs: nowMs,
        endMs: nowMs + fallbackMinutes * 60 * 1000,
    };
}

function cleanRecurringTitle(title: string) {
    // Build "Bitcoin Up or Down - 5 Minutes" style title
    const base = title.replace(/\s*-\s*[A-Za-z]{3,9}\s+\d{1,2},?.*$/i, '').trim();
    const timeMatch = title.match(/(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i);
    if (timeMatch) {
        function toMin(time: string, ampm: string) {
            const [h, m] = time.split(':').map(Number);
            let hrs = h;
            if (ampm.toUpperCase() === 'PM' && h !== 12) hrs += 12;
            if (ampm.toUpperCase() === 'AM' && h === 12) hrs = 0;
            return hrs * 60 + m;
        }
        const s = toMin(timeMatch[1], timeMatch[2]);
        let e = toMin(timeMatch[3], timeMatch[4]);
        if (e <= s) e += 24 * 60;
        const diff = e - s;
        if (diff <= 7) return `${base} - 5 Minutes`;
        if (diff <= 30) return `${base} - 15 Minutes`;
        if (diff <= 90) return `${base} - 1 Hour`;
        if (diff <= 300) return `${base} - 4 Hours`;
        return `${base} - 1 Day`;
    }
    // Fallback: check if "N Minutes" or "1 Day" already present
    if (/(\d+\s*min|1\s*day)/i.test(title)) return base + title.match(/\s*-\s*(\d+\s*Minutes?|1\s*Day)/i)?.[0] || '';
    return base;
}

function parseAssetLabel(title: string): string {
    const match = title.match(/^(Bitcoin|Ethereum|Solana|XRP|Dogecoin|BNB|Hyperliquid|Cardano|SUI|HYPE)/i);
    return match ? match[1] : 'Unknown';
}

/**
 * Convert an expiration-menu token (e.g. "5m", "1h", "1d", "end-of-day") into
 * a positive number of seconds from now for the CLOB `expiration` field.
 * Returns 0 for GTC (no expiration).
 */
function parseExpirationOption(opt: string): number {
    if (!opt) return 0;
    const match = opt.match(/^(\d+)\s*([smhd])$/i);
    if (match) {
        const n = parseInt(match[1], 10);
        const unit = match[2].toLowerCase();
        switch (unit) {
            case 's': return n;
            case 'm': return n * 60;
            case 'h': return n * 3600;
            case 'd': return n * 86400;
        }
    }
    if (opt === 'end-of-day') {
        const end = new Date();
        end.setHours(23, 59, 59, 0);
        return Math.max(0, Math.floor((end.getTime() - Date.now()) / 1000));
    }
    return 0;
}

function estimateBuyFeeUsd(makerUsd: number, price: number, feeRateBps: number): number {
    if (!Number.isFinite(makerUsd) || makerUsd <= 0) return 0;
    if (!Number.isFinite(price) || price <= 0 || price >= 1) return 0;
    const rate = feeRateBps > 0 ? feeRateBps / 10_000 : 0;
    if (rate <= 0) return 0;
    const makerMicros = Math.round(makerUsd * 1e6);
    const feeMicros = Math.ceil(makerMicros * rate * (1 - price));
    return feeMicros / 1e6;
}

export function getStableOutcomeBySide(outcomes: any[], side: 'YES' | 'NO') {
    if (!outcomes || !outcomes.length) return undefined;

    // 1. Exact match
    let match = outcomes.find(o => {
        const n = (o.name || '').toLowerCase();
        if (side === 'YES') return n === 'yes' || n === 'up';
        if (side === 'NO') return n === 'no' || n === 'down';
        return false;
    });
    if (match) return match;

    // 2. Partial match (whole word boundaries to prevent 'up' matching 'Group')
    match = outcomes.find(o => {
        const n = (o.name || '').toLowerCase();
        if (side === 'YES') return /\b(yes|up)\b/.test(n);
        if (side === 'NO') return /\b(no|down)\b/.test(n);
        return false;
    });
    if (match) return match;

    // 3. Stable ID-based fallback (prevents flipping if API reorders)
    const sorted = [...outcomes].sort((a, b) => {
        const keyA = String(a.id || a.clobTokenId || a.name || 'A');
        const keyB = String(b.id || b.clobTokenId || b.name || 'B');
        return keyA.localeCompare(keyB);
    });
    return side === 'YES' ? sorted[0] : (sorted[1] || sorted[0]);
}

export default function MarketPage() {
    const { id, slug } = useParams<{ id?: string; slug?: string }>();
    const marketId = (slug || id) as string;

    const [searchParams] = useSearchParams();
    const urlOutcomeId = searchParams.get('outcomeId');
    const urlSide = searchParams.get('side')?.toUpperCase() as 'YES' | 'NO' | null;

    // Local State for Interaction
    const [selectedOutcomeId, setSelectedOutcomeId] = useState<string | null>(urlOutcomeId);
    const [tradeType, setTradeType] = useState<'BUY' | 'SELL'>('BUY');
    const [side, setSide] = useState<'YES' | 'NO'>(urlSide || 'YES');
    const [shares, setShares] = useState<string>('');
    const [limitPrice, setLimitPrice] = useState<string>('');
    const [orderType, setOrderType] = useState<'Limit' | 'Market'>('Market');
    const [showOrderTypeMenu, setShowOrderTypeMenu] = useState(false);
    const [marketAmount, setMarketAmount] = useState<string>('');
    const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
    const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
    const [sellPercentage, setSellPercentage] = useState<number>(0);
    const [isExpirationEnabled, setIsExpirationEnabled] = useState(false);
    const [expirationOption, setExpirationOption] = useState<string>('5m');
    const [isExpirationDropdownOpen, setIsExpirationDropdownOpen] = useState(false);
    const [sellStep, setSellStep] = useState<'input' | 'confirm' | 'success'>('input');
    const [buyFeeRateBps, setBuyFeeRateBps] = useState<number>(0);
    const navigate = useNavigate();

    const { address } = useAccount();

    const [orderBookSide, setOrderBookSide] = useState<'YES' | 'NO'>('YES');

    const [isOutcomesExpanded, setIsOutcomesExpanded] = useState(false);

    const handleSelectSide = (nextSide: 'YES' | 'NO') => {
        setSide(nextSide);
        if (outcomesWithLivePrices?.length && nextSide) {
            // More robust outcome matching using stable ID logic
            const sideOutcome = getStableOutcomeBySide(outcomesWithLivePrices, nextSide);

            if (sideOutcome) {
                setSelectedOutcomeId(sideOutcome.id);
            }
        }
    };
    const [isRulesExpanded, setIsRulesExpanded] = useState(true);

    // Sticky Shrinking Header State
    const [isCompactHeader, setIsCompactHeader] = useState(false);
    const leftColRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleScroll = () => {
            setIsCompactHeader(window.scrollY > 150);
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Sync order book side whenever trade panel side changes
    useEffect(() => {
        setOrderBookSide(side);
    }, [side]);

    const {
        data: market,
        isLoading: isMarketLoading,
    } = useMarketQuery({
        variables: marketId,
        enabled: !!marketId,
    });
    // Read trading state directly (Zustand getState is safe to call synchronously).
    // Positions on Polymarket are keyed by the proxy address for Deposit Wallet users.
    const _tradingSnap = useStore.getState().trading;
    const positionsAddress = (
        (_tradingSnap.signatureType === 2 || _tradingSnap.signatureType === 3) && _tradingSnap.proxyAddress
    ) ? _tradingSnap.proxyAddress : address;

    const {
        data: positions,
        isLoading: isPositionsLoading,
        refetch: refetchPositions,
    } = useQuery({
        queryKey: ['marketPositions', positionsAddress, market?.id],
        queryFn: async () => {
            if (!positionsAddress || !market) return [];
            try {
                // 1. Resolve the single, exact active condition ID
                const outcomes = market.outcomes || [];
                const firstOutcome = outcomes[0];
                const activeCondId = firstOutcome?.conditionId || market.conditionId?.split(',')[0];

                if (!activeCondId) return [];

                // 2. Fetch from the exact custom endpoint requested by the user
                const response = await fetch(
                    `/api/data/positions?user=${positionsAddress}&sizeThreshold=.1&market=${activeCondId}&limit=200`
                );
                if (!response.ok) return [];
                const data = await response.json();
                return data;
            } catch (e) {
                console.error("Failed to fetch positions from API", e);
                return [];
            }
        },
        enabled: !!positionsAddress && !!market,
        refetchInterval: 5000, // Refresh every 5s to catch live updates instantly!
    });

    const {
        data: userTrades,
        isLoading: isTradesLoading,
        refetch: refetchTrades,
    } = useQuery({
        queryKey: ['userTrades', address, marketId],
        queryFn: () => getUserTrades(address!, { limit: 200 }),
        enabled: !!address,
        refetchInterval: 5000, // Sync every 5 seconds to catch live fills instantly!
    });

    const { clearOptimisticPositions } = useStore();

    // Auto-clear optimistic positions when the query successfully refreshes or loads new data
    useEffect(() => {
        if (positions && !isPositionsLoading) {
            clearOptimisticPositions(marketId);
        }
    }, [positions, isPositionsLoading, marketId, clearOptimisticPositions]);

    // ── 1. Core Asset & Type Detection ──
    const assetInfo = useMemo(() => {
        if (!market) return null;
        return getUnderlyingAsset(market.title, market.category);
    }, [market]);

    const targetPrice = useMemo(() => {
        if (!market) return null;
        return extractTargetPrice(market.title);
    }, [market]);

    const isRecurring = useMemo(() => isRecurringMarket(market), [market]);
    const outcomeLabels = useMemo(() => getMarketOutcomeLabels(market), [market]);

    const {
        data: outcomes,
    } = useMarketOutcomesQuery({
        variables: marketId,
        enabled: !!market,
    });


    // Chart State
    const [chartInterval, setChartInterval] = useState<ChartInterval>('all');
    const [activeChartTab, setActiveChartTab] = useState<ChartTab>('probability');
    const [chartViewMode, setChartViewMode] = useState<'multi' | 'single'>('multi');
    const [hoveredOhlc, setHoveredOhlc] = useState<any>(null);



    const recurringAssetSearch = useMemo(() => {
        if (!market) return '';
        if (assetInfo?.label) return assetInfo.label.toLowerCase();
        const lower = market.title.toLowerCase();
        const candidates = ['bitcoin', 'ethereum', 'solana', 'xrp', 'dogecoin', 'cardano', 'btc', 'eth', 'sol', 'doge', 'ada'];
        return candidates.find((candidate) => lower.includes(candidate)) || market.title.split(' ')[0].toLowerCase();
    }, [assetInfo?.label, market]);

    const recurringPoolQuery = useQuery({
        queryKey: ['recurring-market-pool', recurringAssetSearch],
        queryFn: () => getMarkets({
            limit: 500,
            search: recurringAssetSearch || undefined,
            // Use 'recurring-pool' which returns ALL upcoming slots for the day
            // without the isTitleTimeActive filter that 'recurring-live' applies.
            // That filter restricts results to only the currently-active window,
            // leaving just 1-2 slots in the navigator instead of the full day.
            marketType: 'recurring-pool',
        }),
        enabled: isRecurring && !!recurringAssetSearch,
        staleTime: 60000,
        refetchInterval: 60000,
        refetchIntervalInBackground: false,
    });

    const getRecurringMarketHref = React.useCallback((entry: { id?: string; slug?: string }) => {
        const target = entry.slug || entry.id;
        return target ? `/event/${target}` : null;
    }, []);

    const matchesRecurringEntry = React.useCallback((entry: { id?: string; eventId?: string; slug?: string }) => {
        const candidates = [
            entry.id,
            entry.eventId,
            entry.slug,
            marketId,
            market?.id,
            market?.eventId,
            market?.slug,
        ]
            .filter(Boolean)
            .map((value) => String(value));

        const entryKeys = new Set(candidates.slice(0, 3));
        return candidates.slice(3).some((value) => entryKeys.has(value));
    }, [market?.eventId, market?.id, market?.slug, marketId]);

    // Fetch ALL recurring markets (all assets) for the related markets sidebar
    const allRecurringQuery = useQuery({
        queryKey: ['recurring-market-all'],
        queryFn: () => getMarkets({
            limit: 200,
            marketType: 'recurring-live',
        }),
        enabled: isRecurring,
        staleTime: 60000,
        refetchInterval: 60000,
        refetchIntervalInBackground: false,
    });

    const currentRecurringDuration = useMemo(() => {
        if (!market) return 5;
        const titleDuration = parseRecurringDurationFromTitle(market.title);
        return normaliseDurationBucket(titleDuration);
    }, [market]);

    const [selectedRecurringDuration, setSelectedRecurringDuration] = useState<number>(5);
    useEffect(() => {
        if (!isRecurring) return;
        setSelectedRecurringDuration(currentRecurringDuration);
    }, [currentRecurringDuration, isRecurring, marketId]);

    // Derive the "family" base title of the current market so we only include
    // sibling slots (same poll type) in the duration buckets.
    // "Ethereum Up or Down - April 23, 5:30AM-5:35AM ET" → "ethereum up or down"
    // "Bitcoin Up or Down - 5 Minutes" → "bitcoin up or down"
    const recurringFamilyBase = useMemo(() => {
        if (!market) return '';
        return market.title
            .replace(/\s*-\s*(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?.*$/i, '')
            .replace(/\s*-\s*\d+\s*min(utes?)?.*$/i, '')
            .trim()
            .toLowerCase();
    }, [market]);

    const recurringDurationBuckets = useMemo(() => {
        const bucketMap = new Map<number, any[]>();
        const pool = recurringPoolQuery.data?.data || [];

        const currentAsset = recurringAssetSearch.toLowerCase();
        for (const recurringMarket of pool) {
            // Only include markets for the same asset to avoid "Go to live market" jumping to BNB/etc.
            const marketAsset = parseAssetLabel(recurringMarket.title).toLowerCase();
            if (marketAsset !== currentAsset) continue;

            const titleDuration = parseRecurringDurationFromTitle(recurringMarket.title);
            const normalizedDuration = normaliseDurationBucket(titleDuration);
            if (!bucketMap.has(normalizedDuration)) bucketMap.set(normalizedDuration, []);
            bucketMap.get(normalizedDuration)!.push(recurringMarket);
        }

        for (const [duration, markets] of bucketMap.entries()) {
            // Sort by the endDate (soonest-ending first — the current/next slots)
            markets.sort((a, b) => new Date(a.endDate).getTime() - new Date(b.endDate).getTime());
            bucketMap.set(duration, markets);
        }

        return bucketMap;
    }, [recurringPoolQuery.data?.data, recurringFamilyBase]);

    const selectedDurationMarkets = recurringDurationBuckets.get(selectedRecurringDuration) || [];
    const selectedDurationIndex = selectedDurationMarkets.findIndex((entry) => matchesRecurringEntry(entry));

    const recurringSlotItems = useMemo(() => {
        if (!selectedDurationMarkets.length) return [];
        const centerIndex = selectedDurationIndex >= 0 ? selectedDurationIndex : 0;

        return selectedDurationMarkets.map((entry, i) => {
            // Use END time for slot labels (matching Polymarket convention)
            // e.g. "Bitcoin Up or Down - April 18, 5:30AM-5:35AM ET" → label "5:35AM"
            const timeMatch = (entry.title || '').match(/\d{1,2}:\d{2}(?:AM|PM)\s*-\s*(\d{1,2}:\d{2}(?:AM|PM))/i);
            const label = timeMatch ? timeMatch[1] : formatET(new Date(entry.endDate), 'time');
            return {
                id: String(entry.id),
                label,
                isActive: i === centerIndex,
                isPast: i < centerIndex,
            };
        });
    }, [selectedDurationIndex, selectedDurationMarkets]);

    // Tick every second so the "live market" lookup below re-evaluates once
    // the current slot's end time passes. Without this, `liveMarket` stays
    // pointed at the old (now-expired) slot until the markets list refetches.
    const [nowTick, setNowTick] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setNowTick(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);

    // Find the currently live market in this duration bucket (first one whose endDate hasn't passed)
    const liveMarket = useMemo(() => {
        const now = nowTick;
        for (const entry of selectedDurationMarkets) {
            if (new Date(entry.endDate).getTime() > now) {
                return entry;
            }
        }
        return null;
    }, [selectedDurationMarkets, nowTick]);

    const liveMarketHref = useMemo(() => {
        if (!liveMarket) return null;
        return getRecurringMarketHref(liveMarket);
    }, [getRecurringMarketHref, liveMarket]);

    const isCurrentLiveMarket = useMemo(() => {
        if (!liveMarket) return false;
        return matchesRecurringEntry(liveMarket);
    }, [liveMarket, matchesRecurringEntry]);

    const recurringWindow = useMemo(() => {
        if (!market) return null;
        // Parse actual slot window times from the title
        // e.g. "Bitcoin Up or Down - April 18, 5:30AM-5:35AM ET"
        const titleMatch = market.title.match(
            /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{1,2}:\d{2})(AM|PM)-(\d{1,2}:\d{2})(AM|PM)/i
        );
        if (titleMatch) {
            const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
            const month = monthNames.indexOf(titleMatch[1].toLowerCase()); // 0-indexed
            const dayOfMonth = parseInt(titleMatch[2]);
            const startTime = titleMatch[3];
            const startAmPm = titleMatch[4].toUpperCase();
            const endTime = titleMatch[5];
            const endAmPm = titleMatch[6].toUpperCase();

            // Use endDate for the year (title doesn't include year)
            const ref = new Date(market.endDate);
            const year = ref.getUTCFullYear();

            function parseTime(time: string, ampm: string) {
                const [h, m] = time.split(':').map(Number);
                let hours = h;
                if (ampm === 'PM' && h !== 12) hours += 12;
                if (ampm === 'AM' && h === 12) hours = 0;
                return { hours, minutes: m };
            }

            const start = parseTime(startTime, startAmPm);
            const end = parseTime(endTime, endAmPm);

            // Title times are ET (UTC-4 EDT). Convert to UTC using Date.UTC
            const offsetHours = 4;
            const startMs = Date.UTC(year, month, dayOfMonth, start.hours + offsetHours, start.minutes);
            let endMs = Date.UTC(year, month, dayOfMonth, end.hours + offsetHours, end.minutes);
            if (endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
            return { startMs, endMs };
        }

        // Try single-time pattern: "Hourly April 23, 7AM ET" → endMs = that time, startMs = endMs - 1h
        const singleTimeMatch = market.title.match(
            /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{1,2})(AM|PM)\s*ET/i
        );
        if (singleTimeMatch) {
            const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
            const month = monthNames.indexOf(singleTimeMatch[1].toLowerCase());
            const dayOfMonth = parseInt(singleTimeMatch[2]);
            let hour = parseInt(singleTimeMatch[3]);
            const ampm = singleTimeMatch[4].toUpperCase();
            if (ampm === 'PM' && hour !== 12) hour += 12;
            if (ampm === 'AM' && hour === 12) hour = 0;
            const ref = new Date(market.endDate || market.startDate || Date.now());
            const year = ref.getUTCFullYear();
            const offsetHours = 4; // EDT
            const startMs = Date.UTC(year, month, dayOfMonth, hour + offsetHours, 0);
            const titleDuration = parseRecurringDurationFromTitle(market.title);
            return { startMs, endMs: startMs + titleDuration * 60 * 1000 };
        }

        // Fallback: derive from endDate + duration
        const titleDuration = parseRecurringDurationFromTitle(market.title);
        return resolveWindowBounds(market.startDate, market.endDate, titleDuration, market.createdAt);
    }, [market]);

    // Related recurring markets: other assets at the same duration bucket
    const relatedRecurringMarkets = useMemo(() => {
        if (!isRecurring || !market) return [];
        const allMarkets = allRecurringQuery.data?.data || [];
        const currentAsset = recurringAssetSearch.toLowerCase();
        const currentBucket = selectedRecurringDuration;

        // Group sibling markets by asset, same duration bucket, different asset
        const seen = new Set<string>();
        return allMarkets
            .filter((m: any) => {
                const titleDuration = parseRecurringDurationFromTitle(m.title);
                const bucket = normaliseDurationBucket(titleDuration);
                if (bucket !== currentBucket) return false;
                // Different asset
                const asset = (m.asset || '').toLowerCase()
                    || (() => {
                        const lower = (m.title || '').toLowerCase();
                        const candidates = ['bitcoin', 'ethereum', 'solana', 'xrp', 'dogecoin', 'bnb', 'hyperliquid'];
                        return candidates.find(c => lower.includes(c)) || '';
                    })();
                if (!asset || asset === currentAsset) return false;
                if (seen.has(asset)) return false;
                seen.add(asset);
                return true;
            })
            .map((m: any) => {
                const upPrice = m.outcomes?.[0]?.price ?? 0;
                return {
                    id: m.id,
                    slug: m.slug || m.id,
                    title: m.title,
                    image: m.image,
                    asset: m.asset || parseAssetLabel(m.title),
                    upPercent: Math.round(upPrice * 100),
                };

            })
            .slice(0, 6);
    }, [isRecurring, market, allRecurringQuery.data, recurringAssetSearch, selectedRecurringDuration]);

    const handleRecurringDurationSelect = (nextDuration: number) => {
        setSelectedRecurringDuration(nextDuration);
        const candidates = recurringDurationBuckets.get(nextDuration) || [];
        if (!candidates.length) return;

        const now = Date.now();
        const target = candidates
            .slice()
            .sort((a, b) => {
                const aEnd = resolveWindowBounds(a.startDate, a.endDate, nextDuration).endMs;
                const bEnd = resolveWindowBounds(b.startDate, b.endDate, nextDuration).endMs;
                return Math.abs(aEnd - now) - Math.abs(bEnd - now);
            })[0];

        const href = target ? getRecurringMarketHref(target) : null;
        if (target && href && !matchesRecurringEntry(target)) {
            navigate(href);
        }
    };

    const goToRecurringSlotIndex = (nextIndex: number) => {
        if (nextIndex < 0 || nextIndex >= selectedDurationMarkets.length) return;
        const target = selectedDurationMarkets[nextIndex];
        const href = target ? getRecurringMarketHref(target) : null;
        if (target && href && !matchesRecurringEntry(target)) {
            navigate(href);
        }
    };

    // ── Polymarket Oracle Prices (Chainlink) for recurring markets ──────────
    // Use API active flag as primary. Fall back to window check if active is undefined.
    const isRecurringLive = isRecurring && recurringWindow && recurringWindow.endMs > Date.now();


    const eventStartTimeISO = useMemo(() => {
        // For recurring markets, the window start is the authoritative slot start (Price to Beat).
        // market.eventStartTime often refers to the parent series or daily bucket, which is incorrect for slots.
        if (isRecurring && recurringWindow?.startMs) {
            return new Date(recurringWindow.startMs).toISOString();
        }
        if (market?.eventStartTime) return market.eventStartTime;
        if (!recurringWindow?.startMs) return '';
        return new Date(recurringWindow.startMs).toISOString();
    }, [isRecurring, market?.eventStartTime, recurringWindow?.startMs]);

    const eventEndTimeISO = useMemo(() => {
        if (!recurringWindow?.endMs) return '';
        return new Date(recurringWindow.endMs).toISOString();
    }, [recurringWindow?.endMs]);

    const polymarketSymbol = assetInfo?.polymarketSymbol || '';

    // Map duration bucket to Polymarket variant string
    // NOTE: Naming is inconsistent on Polymarket's side — 5-min is "fiveminute"
    // but 15-min is just "fifteen" (not "fifteenminute"). Verified from their SSR.
    const polymarketVariant = useMemo(() => {
        if (!isRecurring) return undefined;
        if (currentRecurringDuration <= 7) return 'fiveminute';
        if (currentRecurringDuration <= 30) return 'fifteen';
        return 'daily';
    }, [isRecurring, currentRecurringDuration]);


    const { data: cryptoPrice, isLoading: isCryptoPriceLoading } = useCryptoPriceQuery({
        variables: { symbol: polymarketSymbol, eventStartTime: eventStartTimeISO, variant: polymarketVariant || '' },
        enabled: isRecurring && !!polymarketSymbol && !!eventStartTimeISO,
        // openPrice is Chainlink-locked at window start — it does NOT change
        // during the window. closePrice is superseded by the Binance WS feed.
        // So a slow reconciler is sufficient.
        // Keep refetching until oracle completion, even if market window has closed.
        // Use faster 5s polling when window has ended to catch resolution quickly.
        refetchInterval: isRecurring ?
            (recurringWindow && recurringWindow.endMs < Date.now() ? 10000 : 15000) :
            undefined,
        refetchIntervalInBackground: false,
    });

    const historyStartTimeISO = useMemo(() => {
        if (!eventStartTimeISO) return '';
        const eventStartMs = new Date(eventStartTimeISO).getTime();
        const nowMs = Date.now();
        // If the event starts in the future, fetch history from the recent past so the chart isn't empty
        if (eventStartMs > nowMs) {
            // For a 5-minute interval, 30 minutes of history is a good amount
            return new Date(nowMs - 30 * 60 * 1000).toISOString();
        }
        return eventStartTimeISO;
    }, [eventStartTimeISO]);

    const { data: priceHistory, isLoading: isPriceHistoryLoading } = useCryptoPriceHistoryQuery({
        variables: {
            symbol: polymarketSymbol,
            eventStartTime: historyStartTimeISO,
            eventEndTime: eventEndTimeISO || undefined,
        },
        enabled: isRecurring && !!polymarketSymbol && !!eventStartTimeISO,
        // Historical minutely data — Binance WS fills the live tail, we only
        // need the server history occasionally to reconcile older minutes.
        refetchInterval: isRecurringLive ? 30_000 : undefined,
        refetchIntervalInBackground: false,
    });

    const resolvedSignal = useMemo(() => {
        // For non-recurring, use API flags
        if (!isRecurring) {
            return market?.active === false || market?.closed === true;
        }

        // For recurring slots:
        // 1. High-confidence resolution signals from API
        if (market?.active === false || market?.closed === true || cryptoPrice?.completed) {
            return true;
        }

        // 2. Window has definitely passed (even if oracle/API is lagging)
        if (recurringWindow && recurringWindow.endMs < Date.now()) {
            return true;
        }

        return false;
    }, [isRecurring, cryptoPrice?.completed, market?.active, market?.closed, recurringWindow]);

    // Sticky resolution state to prevent UI flickering during background refetches
    const [isResolved, setIsResolved] = useState(false);

    // Reset states when marketId changes to prevent old results leaking into live markets
    useEffect(() => {
        setIsResolved(false);
        setStickyResolvedOutcome(null);
        setShares('');
        setMarketAmount('');
        setLimitPrice('');
        setSellPercentage(0);
        setSellStep('input');
        setTradeType('BUY');
    }, [marketId]);

    useEffect(() => {
        if (isRecurring) {
            // For recurring markets, exactly tie the UI state to the precise local timer
            if (isRecurringLive) {
                setIsResolved(false);
            } else {
                setIsResolved(true);
            }
            return;
        }

        // For non-recurring markets, rely on the API signal
        if (resolvedSignal) {
            setIsResolved(true);
        }
    }, [resolvedSignal, isRecurringLive, isRecurring]);

    // Binance WebSocket for instant Current Price (sub-second updates)
    const binanceWsPrice = useBinanceWsPrice(
        assetInfo?.symbol,
        !!isRecurringLive || (!!assetInfo && !isResolved),
    );

    const resolvedOutcome = useMemo(() => {
        if (!isResolved) return null;
        if (isRecurring) {
            // If oracle hasn't settled yet but window is over, it's still resolving
            if (!cryptoPrice || !cryptoPrice.completed) return 'Resolving...';
            // Polymarket "UP" rule: Price at end >= Price at start (Price to Beat)
            return cryptoPrice.closePrice >= cryptoPrice.openPrice ? 'UP' : 'DOWN';
        }
        // Fallback: look for outcome with price 1.0 (settled)
        const settled = outcomes?.find(o => o.price === 1);
        if (settled) return settled.name;
        return null;
    }, [isResolved, isRecurring, cryptoPrice, outcomes]);

    // Sticky outcome to prevent reverting to "Resolving..." or flickering between outcomes
    // Once we have a "completed" oracle result, we lock it in.
    const [stickyResolvedOutcome, setStickyResolvedOutcome] = useState<string | null>(null);
    useEffect(() => {
        const isOracleComplete = isRecurring ? !!cryptoPrice?.completed : true;
        if (resolvedOutcome && resolvedOutcome !== 'Resolving...' && isOracleComplete) {
            setStickyResolvedOutcome(resolvedOutcome);
        }
    }, [resolvedOutcome, cryptoPrice?.completed, isRecurring]);

    const finalOutcome = stickyResolvedOutcome || resolvedOutcome;

    // Binance OHLC — only for non-recurring candlestick/asset charts
    const { data: ohlcData, isLoading: isOhlcLoading } = useOHLCQuery({
        variables: {
            symbol: assetInfo?.symbol || '',
            interval: chartInterval === '1h' ? '1m' :
                chartInterval === '6h' ? '5m' :
                    chartInterval === '1d' ? '15m' :
                        chartInterval === '1w' ? '1h' : '4h',
            limit: 100,
        },
        enabled: !isRecurring && !!assetInfo?.symbol && (activeChartTab === 'candlestick' || activeChartTab === 'asset'),
    });



    // ── Pre-calculate probability legend (YES/NO) ──
    const { legendYesPrice, legendNoPrice } = useMemo(() => {
        if (!outcomes || outcomes.length < 2) return {};
        // Robust check for Yes/Up and No/Down
        const yes = getStableOutcomeBySide(outcomes, 'YES');
        const no = getStableOutcomeBySide(outcomes, 'NO');
        if (yes && no) {
            return {
                legendYesPrice: yes.price ? yes.price * 100 : undefined,
                legendNoPrice: no.price ? no.price * 100 : undefined
            };
        }
        const sorted = [...outcomes].sort((a, b) => (b.price || 0) - (a.price || 0));
        return {
            legendYesPrice: sorted[0]?.price ? sorted[0].price * 100 : undefined,
            legendNoPrice: undefined
        };
    }, [outcomes]);

    // Live WebSocket prices for all outcomes.
    // Once the market has closed / ended, we stop subscribing so the UI
    // doesn't keep nudging numbers (residual order-book churn) after resolution.
    const isMarketClosed = useMemo(() => {
        if (!market) return false;
        if (market.closed === true) return true;
        if (market.active === false) return true;
        if (market.acceptingOrders === false) return true;
        if (market.endDate) {
            const endMs = new Date(market.endDate).getTime();
            if (Number.isFinite(endMs) && endMs < Date.now()) return true;
        }
        return false;
    }, [market]);
    const livePrices = useRealTimePrices(
        isMarketClosed ? [] : (market?.clobTokenIds || []),
    );

    const { trading, optimisticPositions, applyOptimisticTrade } = useStore();
    const { placeOrder, isSubmitting } = useTrading();
    const queryClient = useQueryClient();


    const maybeReopenTradingSetup = (err: unknown) => {
        const raw = err && typeof err === 'object' && 'message' in err
            ? String((err as any).message || '')
            : String(err || '');
        const lower = raw.toLowerCase();
        if (
            lower.includes('step 1') ||
            lower.includes('step 2') ||
            lower.includes('step 3') ||
            lower.includes('re-run trading setup') ||
            lower.includes('complete trading setup')
        ) {
            setIsDepositModalOpen(true);
        }
    };

    const handleTradeClick = async () => {
        // Gate 1: Wallet must be connected
        if (!address) {
            toast({
                title: 'Wallet Required',
                description: 'Please connect your wallet to trade.',
                variant: 'destructive',
            });
            return;
        }

        // Gate 2: Terms must be accepted
        if (!trading.isTermsAccepted) {
            setIsTermsModalOpen(true);
            return;
        }

        // Gate 3: Trading Onboarding Check
        // Fundamental infrastructure (Proxy, API, Approvals) must be ready.
        if (isOnboardingRequired(trading, address)) {
            setIsDepositModalOpen(true);
            return;
        }

        // Gate 4: Situational Deposit Check (Buy Flow)
        // If they are onboarded but just need more funds for this specific trade.
        const requiredAmount = tradeType === 'BUY' ? buyPayableNow.totalUsd : 0;
        if (tradeType === 'BUY' && isDepositRequired(trading, requiredAmount)) {
            setIsDepositModalOpen(true);
            return;
        }

        const targetOutcome = isBinaryMain
            ? (side === 'YES' ? yesOutcome : noOutcome)
            : activeOutcome;
        const tokenId = targetOutcome?.clobTokenId;

        if (!tokenId) {
            toast({ title: 'No token', description: 'Could not determine market token ID.', variant: 'destructive' });
            return;
        }

        // ── SELL flow ─────────────────────────────────────────────────────────
        if (tradeType === 'SELL') {
            if (sellStep === 'input') {
                setSellStep('confirm');
                return;
            }
            if (sellStep === 'confirm') {
                const sellShares = parseFloat(shares || '0');

                if (!sellShares) return;

                try {
                    const result = await placeOrder({
                        tokenId,
                        side,
                        tradeType: 'SELL',
                        orderType,
                        shares: sellShares,
                        limitPrice: parseFloat(limitPrice || '0') || displayPrice,
                        negRisk: !!market?.negRisk || (outcomes?.length || 0) > 2,
                        conditionId: market?.conditionId,
                        expirationSeconds: isExpirationEnabled ? (
                            expirationOption === '5m' ? 300 :
                                expirationOption === '1h' ? 3600 :
                                    expirationOption === '1d' ? 86400 : 0
                        ) : 0,
                    });

                    if (result.success) {
                        const execPrice = parseFloat(limitPrice || '0') || displayPrice;

                        // Save execution data instantly to local storage
                        saveLocalTrade({
                            marketId: market?.conditionId || marketId,
                            tokenId,
                            outcome: side,
                            side: 'SELL',
                            executedPrice: execPrice,
                            executedShares: sellShares,
                            totalCost: sellShares * execPrice,
                            orderId: result.orderID || "",
                            title: market?.title,
                            icon: market?.image,
                        });



                        applyOptimisticTrade({
                            marketId,
                            outcome: side,
                            shares: sellShares,
                            price: execPrice,
                            type: 'SELL',
                        });
                        setSellStep('success');
                        // Instant refresh of trades and positions
                        refetchTrades();
                        refetchPositions();
                        queryClient.invalidateQueries({ queryKey: ['userTrades'] });
                        queryClient.invalidateQueries({ queryKey: ['positions'] });
                        setTimeout(() => {
                            refetchTrades();
                            refetchPositions();
                            queryClient.invalidateQueries({ queryKey: ['userTrades'] });
                            queryClient.invalidateQueries({ queryKey: ['positions'] });
                        }, 3000);
                    }
                } catch (err) {
                    // Error toast is already shown by useTrading
                    maybeReopenTradingSetup(err);
                }
                return;
            }
        }

        // ── BUY flow ──────────────────────────────────────────────────────────

        const buyShares = orderType === 'Market'
            ? parseFloat((parseFloat(marketAmount || '0') / (displayPrice || 1)).toFixed(4))
            : parseFloat(shares || '0');

        if (!buyShares || buyShares <= 0) {
            toast({ title: 'Invalid amount', description: 'Please enter a valid number of shares.', variant: 'destructive' });
            return;
        }

        try {
            const result = await placeOrder({
                tokenId,
                side,
                tradeType: 'BUY',
                orderType,
                shares: orderType === 'Limit' ? buyShares : undefined,
                limitPrice: orderType === 'Limit' ? (parseFloat(limitPrice || '0') || displayPrice) : undefined,
                marketAmount: orderType === 'Market' ? parseFloat(marketAmount || '0') : undefined,
                negRisk: !!market?.negRisk || (outcomes?.length || 0) > 2,
                conditionId: market?.conditionId,
                expirationSeconds: isExpirationEnabled ? (
                    expirationOption === '5m' ? 300 :
                        expirationOption === '1h' ? 3600 :
                            expirationOption === '1d' ? 86400 : 0
                ) : 0,
            });

            if (result.success) {
                const execPrice = orderType === 'Market' ? displayPrice : (parseFloat(limitPrice || '0') || displayPrice);

                // Save execution data instantly to local storage
                saveLocalTrade({
                    marketId: market?.conditionId || marketId,
                    tokenId,
                    outcome: side,
                    side: 'BUY',
                    executedPrice: execPrice,
                    executedShares: buyShares,
                    totalCost: buyShares * execPrice,
                    orderId: result.orderID || "",
                    title: market?.title,
                    icon: market?.image,
                });



                applyOptimisticTrade({
                    marketId,
                    outcome: side,
                    shares: buyShares,
                    price: execPrice,
                    type: 'BUY',
                    title: market?.title,
                    conditionId: marketId,
                    endDate: market?.endDate,
                    icon: market?.image,
                });
                // Instant refresh of trades and positions
                refetchTrades();
                refetchPositions();
                queryClient.invalidateQueries({ queryKey: ['userTrades'] });
                queryClient.invalidateQueries({ queryKey: ['positions'] });
                setTimeout(() => {
                    refetchTrades();
                    refetchPositions();
                    queryClient.invalidateQueries({ queryKey: ['userTrades'] });
                    queryClient.invalidateQueries({ queryKey: ['positions'] });
                }, 3000);
            }
        } catch (err) {
            // Error toast is already shown by useTrading
            maybeReopenTradingSetup(err);
        }
    };

    const handleResetTrade = () => {
        setSellStep('input');
        setShares('');
        setMarketAmount('');
        setSellPercentage(0);
    };

    // Merge live prices with outcomes
    const outcomesWithLivePrices = useMemo(() => {
        return outcomes?.map((outcome) => {
            const livePrice = livePrices && outcome.clobTokenId && outcome.clobTokenId !== '_timestamp'
                ? (livePrices as any)[outcome.clobTokenId]
                : undefined;

            const livePriceNo = livePrices && outcome.clobTokenIdNo
                ? (livePrices as any)[outcome.clobTokenIdNo]
                : undefined;

            const basePrice = (livePrice !== undefined && livePrice !== null) ? livePrice : outcome.price;
            const baseNoPrice = (livePriceNo !== undefined && livePriceNo !== null)
                ? livePriceNo
                : (outcome.noPrice !== undefined && outcome.noPrice !== null ? outcome.noPrice : (1 - basePrice));

            return {
                ...outcome,
                price: basePrice,
                noPrice: baseNoPrice
            };
        });
    }, [outcomes, livePrices]);

    useEffect(() => {
        if (outcomesWithLivePrices && outcomesWithLivePrices.length > 0) {
            const isBinaryEnv = outcomes?.length === 2 && !!outcomes?.find(o => {
                const name = (o.name || '').toLowerCase();
                return name === 'yes' || name === 'up';
            });

            if (!selectedOutcomeId) {
                const sortedList = [...outcomesWithLivePrices].sort((a, b) => (b.price || 0) - (a.price || 0));
                const defaultOutcome = isBinaryEnv
                    ? sortedList.find(o => {
                        const name = (o.name || '').toLowerCase();
                        return name === 'yes' || name === 'up';
                    }) || sortedList[0]
                    : sortedList[0];

                setSelectedOutcomeId(defaultOutcome.id);
            }
            else {
                // Update selected outcome when side changes (for binary)
                const current = outcomesWithLivePrices.find(o => o.id === selectedOutcomeId);
                if (current) {
                    const isBinary = outcomes?.length === 2 && !!outcomes?.find(o => {
                        const name = (o.name || '').toLowerCase();
                        return name === 'yes' || name === 'up';
                    });
                    const target = isBinary
                        ? (getStableOutcomeBySide(outcomesWithLivePrices, side) || current)
                        : current;

                    if (target.id !== selectedOutcomeId) {
                        setSelectedOutcomeId(target.id);
                    }
                }
            }
        }
    }, [selectedOutcomeId, side, outcomes, outcomesWithLivePrices]);

    // Switch to probability chart when an outcome is selected
    useEffect(() => {
        if (selectedOutcomeId) {
            setActiveChartTab('probability');
        }
    }, [selectedOutcomeId]);

    const chartOutcomes: OutcomeSeries[] = useMemo(() => {
        if (!outcomesWithLivePrices?.length) return [];
        const isBin = outcomes?.length === 2;

        // Use the selected outcome when present, otherwise default to YES for binary.
        const active = selectedOutcomeId
            ? outcomesWithLivePrices.find(o => o.id === selectedOutcomeId)
            : (isBin
                ? getStableOutcomeBySide(outcomesWithLivePrices, 'YES')
                : outcomesWithLivePrices.find(o => o.id === selectedOutcomeId)
            ) || outcomesWithLivePrices[0];

        const eligible = outcomesWithLivePrices.filter(o => {
            if (isBin && o.name === 'No') return false;
            if (o.name === 'Other') return false;
            if (o.name.startsWith('Person ')) return false;
            return !!o.clobTokenId;
        });

        // If in 'single' mode, only show the active outcome
        const finalSet = chartViewMode === 'single'
            ? [active]
            : (() => {
                const top4 = [...eligible].sort((a, b) => (b.price || 0) - (a.price || 0)).slice(0, 4);
                const set = [...top4];
                if (active && !set.find(o => o.id === active.id)) {
                    set.pop();
                    set.push(active);
                }
                return set;
            })();

        const filteredOutcomes = finalSet.filter((o): o is NonNullable<typeof o> => Boolean(o));
        return filteredOutcomes
            .map((o, i) => ({
                id: o.id,
                name: (isBin && o.name === 'Yes') ? (market?.title ?? 'Yes') : o.name,
                clobTokenId: o.clobTokenId!,
                color: OUTCOME_COLORS[i] ?? '#6baaf5',
                currentPrice: o.price,
            }));
    }, [outcomesWithLivePrices, outcomes, market, selectedOutcomeId, chartViewMode]);

    const isBinaryMain = outcomes?.length === 2;

    const activeOutcome = selectedOutcomeId
        ? outcomesWithLivePrices?.find((o: any) => o.id === selectedOutcomeId)
        : isBinaryMain
            ? getStableOutcomeBySide(outcomesWithLivePrices || [], 'YES') || outcomesWithLivePrices?.[0]
            : outcomesWithLivePrices?.find((o: any) => o.id === selectedOutcomeId) || outcomesWithLivePrices?.[0];
    const activeTokenId = activeOutcome?.clobTokenId;

    useEffect(() => {
        let cancelled = false;
        const apiKeys = trading.apiKeys;
        if (!activeTokenId || !address || !apiKeys?.apiKey || !apiKeys?.secret || !apiKeys?.passphrase) {
            setBuyFeeRateBps(0);
            return;
        }

        const loadFeeRate = async () => {
            try {
                const res = await fetch('/api/trade', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'get-fee-rate',
                        tokenId: activeTokenId,
                        apiKeys,
                        address,
                    }),
                });
                const data = await res.json().catch(() => ({}));
                const bps = Number(data?.base_fee ?? data?.fee_rate_bps ?? data?.feeRateBps ?? 0);
                if (!cancelled) {
                    setBuyFeeRateBps(Number.isFinite(bps) ? bps : 0);
                }
            } catch {
                if (!cancelled) {
                    setBuyFeeRateBps(0);
                }
            }
        };

        loadFeeRate();
        return () => {
            cancelled = true;
        };
    }, [activeTokenId, trading.apiKeys, address]);

    const yesOutcome = getStableOutcomeBySide(outcomesWithLivePrices || [], 'YES') || outcomesWithLivePrices?.[0];
    const noOutcome = getStableOutcomeBySide(outcomesWithLivePrices || [], 'NO') || outcomesWithLivePrices?.[1];

    // Use actual prices from outcomes if they exist, otherwise fallback to complement
    const yesPrice = yesOutcome?.price ?? (side === 'YES' ? activeOutcome?.price : (1 - (activeOutcome?.price || 0.5)));
    const noPrice = noOutcome?.price ?? (side === 'NO' ? activeOutcome?.price : (1 - (activeOutcome?.price || 0.5)));

    // Unified Position Engine: reads positions directly from the Polymarket API (via usePositionsQuery) for exact consistency
    const calculatedPositions = useMemo(() => {
        if (!market || !yesOutcome || !noOutcome || !positions) return [];

        const yesTokenId = yesOutcome.clobTokenId;
        const noTokenId = noOutcome.clobTokenId;

        // Filter positions for this market
        const marketPositions = positions.filter((p: any) => {
            const pConditionId = p.conditionId ? String(p.conditionId).toLowerCase() : null;
            const activeCondId = yesOutcome?.conditionId || market.conditionId?.split(',')[0];
            const mConditionId = activeCondId ? String(activeCondId).toLowerCase() : null;
            const pTokenId = p.clobTokenId || p.asset || p.tokenId;

            const isSameCondition = pConditionId && mConditionId && pConditionId === mConditionId;
            const isSameToken = pTokenId && (pTokenId === yesTokenId || pTokenId === noTokenId);

            return isSameCondition || isSameToken;
        });

        return marketPositions.map((pos: any) => {
            const size = parseFloat(pos.size || pos.shares || '0');
            const avgPrice = parseFloat(pos.avgPrice || '0');
            const pOutcome = (pos.outcome || '').toUpperCase();

            // Check if it matches the YES outcome
            const isYes = pOutcome === 'YES' || pOutcome === 'UP' || pOutcome === 'LONG' || pos.clobTokenId === yesTokenId;

            const currentPrice = isYes ? yesPrice : noPrice;
            const invested = pos.invested || (size * avgPrice);
            const currentValue = size * currentPrice;
            const pnl = pos.totalPnl || pos.cashPnl || (currentValue - invested);
            const pct = invested > 0 ? (pnl / invested) * 100 : 0;

            const outcomeName = isYes
                ? (yesOutcome.name || 'UP')
                : (noOutcome.name || 'DOWN');

            return {
                marketId,
                conditionId: market.conditionId,
                outcome: outcomeName.toUpperCase(),
                shares: size,
                size: String(size),
                avgPrice,
                invested,
                currentPrice,
                currentValue,
                pnl,
                cashPnl: pnl,
                pct,
                clobTokenId: pos.clobTokenId || (isYes ? yesTokenId : noTokenId),
            };
        });
    }, [positions, market, yesOutcome, noOutcome, yesPrice, noPrice, marketId]);

    const activePosition = useMemo(() => {
        if (!calculatedPositions) return null;
        return calculatedPositions.find((p: any) => {
            const outcome = p.outcome.toUpperCase();
            const isYesSide = outcome === 'YES' || outcome === 'UP';
            const isNoSide = outcome === 'NO' || outcome === 'DOWN';
            return side === 'YES' ? isYesSide : isNoSide;
        }) || null;
    }, [calculatedPositions, side]);

    const allMarketPositions = useMemo(() => {
        return calculatedPositions || [];
    }, [calculatedPositions]);

    // Rounded pair for recurring markets to ensure they sum to 100
    const [roundedYes, roundedNo] = useMemo(() => {
        if (!isRecurring) return [formatCent(yesPrice), formatCent(noPrice)];
        return getRoundedPair(yesPrice, noPrice);
    }, [isRecurring, yesPrice, noPrice]);

    // Display price should favor the actual side outcome's price
    const displayPrice = side === 'YES' ? (yesPrice || 0) : (noPrice || 0);
    const displayCent = side === 'YES' ? roundedYes : roundedNo;

    const buyPayableNow = useMemo(() => {
        if (tradeType !== 'BUY') {
            return { totalUsd: 0, feeUsd: 0 };
        }

        if (orderType === 'Market') {
            const inputTotal = Math.floor((parseFloat(marketAmount || '0') || 0) * 100) / 100;
            if (!Number.isFinite(inputTotal) || inputTotal <= 0) {
                return { totalUsd: 0, feeUsd: 0 };
            }

            const marketPriceForOrder = 0.99;
            const rate = buyFeeRateBps > 0 ? buyFeeRateBps / 10_000 : 0;
            const multiplier = rate > 0 ? (1 + rate * (1 - marketPriceForOrder)) : 1;
            const makerUsd = Math.max(1, Math.ceil((inputTotal / multiplier) * 100) / 100);
            const feeUsd = estimateBuyFeeUsd(makerUsd, marketPriceForOrder, buyFeeRateBps);
            const totalUsd = makerUsd + feeUsd;
            return { totalUsd, feeUsd };
        }

        const shareCount = parseFloat(shares || '0') || 0;
        const limitPx = parseFloat(limitPrice || '0') || displayPrice || 0;
        if (shareCount <= 0 || limitPx <= 0) {
            return { totalUsd: 0, feeUsd: 0 };
        }
        const makerUsd = shareCount * limitPx;
        const feeUsd = estimateBuyFeeUsd(makerUsd, limitPx, buyFeeRateBps);
        return { totalUsd: makerUsd + feeUsd, feeUsd };
    }, [tradeType, orderType, marketAmount, shares, limitPrice, displayPrice, buyFeeRateBps]);

    const maxShares = useMemo(() => {
        const balance = trading.balance || 0;
        const price = orderType === 'Market' ? (displayPrice || 0) : (parseFloat(limitPrice || '0') || displayPrice || 0);
        if (price <= 0) return 0;
        return Math.floor(balance / price);
    }, [trading.balance, orderType, limitPrice, displayPrice]);

    const shareCount = parseFloat(shares) || 0;
    const priceValue = parseFloat(limitPrice) || displayPrice || 0;

    // Calculations
    // Automatically populate shares with active position size when switching to SELL tab,
    // changing outcome sides, or switching markets. Since this ONLY depends on
    // [tradeType, side, marketId], it is 100% stable and will never clear/wipe
    // inputs during live price updates or user typing!
    useEffect(() => {
        if (tradeType === 'SELL') {
            if (activePosition) {
                // If there's an active position, set shares to its exact size
                setShares(activePosition.shares.toString());
                if (displayPrice > 0) {
                    setMarketAmount((activePosition.shares * displayPrice).toFixed(2));
                } else {
                    setMarketAmount('0.00');
                }
                setSellPercentage(100);
            } else {
                setShares('');
                setMarketAmount('');
                setSellPercentage(0);
            }
        }
    }, [tradeType, side, marketId]);

    if (isMarketLoading) {
        return <MarketPageSkeleton />;
    }

    if (!market) {
        return (
            <div className="container py-10">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>
                        Failed to load market details. Please try again later.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }


    return (
        <div className="bg-[#0d0e12]">
            {/* Removed CategoryBar per request */}
            <main className="container max-w-screen-xl mx-auto pt-8 px-4 md:px-6 lg:px-8 relative">

                {/* Sticky Header */}
                <div
                    className={cn(
                        "fixed top-[64px] left-0 right-0 z-40 pointer-events-none transition-all duration-500 ease-out",
                        isCompactHeader ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-6"
                    )}
                >
                    <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 flex gap-8">
                        <div className="flex-1 min-w-0 flex items-center gap-3 bg-[#0d0e12]/95 backdrop-blur-xl border-x border-b border-[#2D2D2D]/40 shadow-[0_8px_30px_rgb(0,0,0,0.5)] pointer-events-auto py-3 px-5 rounded-b-2xl">
                            {market.image && (
                                <img src={market.image} alt={market.title} className="w-8 h-8 rounded-lg object-cover flex-shrink-0 border border-white/10" />
                            )}
                            <h1 className="font-bold text-[#e1e4e8] text-[15px] truncate leading-tight tracking-tight">
                                {market.title}
                            </h1>
                        </div>
                        <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 hidden lg:block" />
                    </div>
                </div>

                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Left Column */}
                    <div ref={leftColRef} className="flex-1 min-w-0 space-y-6 pb-24 md:pb-8">

                        {/* ── Recurring market layout ───────────────────────── */}
                        {isRecurring && (
                            <RecurringMarketView
                                market={market}
                                cryptoPrice={cryptoPrice ?? undefined}
                                priceHistory={priceHistory ?? undefined}
                                liveWsPrice={binanceWsPrice}
                                isPriceLoading={isCryptoPriceLoading || isPriceHistoryLoading}
                                assetInfo={assetInfo}
                                activeOutcome={activeOutcome}
                                orderBookSide={orderBookSide}
                                onOrderBookSideChange={setOrderBookSide}
                                recurringTitle={cleanRecurringTitle(market.title)}
                                windowStartMs={recurringWindow?.startMs}
                                windowEndMs={recurringWindow?.endMs}
                                slotNavItems={recurringSlotItems}
                                onSelectSlot={(nextMarketId) => {
                                    const target = selectedDurationMarkets.find((entry) => String(entry.id) === String(nextMarketId));
                                    const href = target ? getRecurringMarketHref(target) : null;
                                    if (target && href && !matchesRecurringEntry(target)) {
                                        navigate(href);
                                    }
                                }}
                                onGoPrevSlot={() => goToRecurringSlotIndex(selectedDurationIndex - 1)}
                                onGoNextSlot={() => goToRecurringSlotIndex(selectedDurationIndex + 1)}
                                hasPrevSlot={selectedDurationIndex > 0}
                                hasNextSlot={selectedDurationIndex >= 0 && selectedDurationIndex < selectedDurationMarkets.length - 1}
                                liveMarketHref={liveMarketHref}
                                showGoToLiveMarket={!isCurrentLiveMarket}
                            />
                        )}

                        {/* ── Standard (non-recurring) layout sections ──────── */}
                        {!isRecurring && (
                            <>
                                {/* Back to Polls Button */}
                                <Link
                                    to="/"
                                    className="flex items-center gap-2 text-[#616880] hover:text-white transition-colors text-[13px] font-bold w-fit group"
                                >
                                    <ChevronLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" />
                                    <span>Back to Polls</span>
                                </Link>

                                {/* New High-Fidelity Header - Figma Image 1 Match */}
                                <MarketHeaderV2
                                    title={market.title}
                                    image={market.image}
                                    yesPrice={activeOutcome?.price || 0.5}
                                    noPrice={1 - (activeOutcome?.price || 0.5)}
                                    yesChange={activeOutcome?.percentChange ?? market.percentChange ?? 0}
                                    volume={market.volume || 0}
                                    liquidity={market.liquidity || 0}
                                    traders={market.traderCount || market.commentCount || 0}
                                    closingDate={market.endDate ? formatET(new Date(market.endDate), 'date') : '---'}
                                    isRecurring={isRecurring}
                                    onVote={(side) => handleSelectSide(side.toUpperCase() as 'YES' | 'NO')}
                                    priceToBeat={targetPrice || undefined}
                                    assetPrice={binanceWsPrice || undefined}
                                />

                                {/* Chart Area */}
                                <div className="space-y-6">
                                    <div className="bg-[#161a24] border border-white/5 rounded-2xl p-6 shadow-2xl">
                                        <ChartHeader
                                            activeTab={activeChartTab}
                                            onTabChange={setActiveChartTab}
                                            interval={chartInterval}
                                            onIntervalChange={setChartInterval}
                                            hasAsset={!!assetInfo}
                                            assetLabel={assetInfo?.label}
                                            yesPrice={legendYesPrice}
                                            noPrice={legendNoPrice}
                                            hoveredOhlc={hoveredOhlc}
                                            viewMode={chartViewMode}
                                            onViewModeChange={setChartViewMode}
                                            activeOutcomeName={activeOutcome?.name}
                                        />

                                        <div className="h-[240px] w-full">
                                            {activeChartTab === 'probability' ? (
                                                <MultiOutcomeChart
                                                    outcomes={chartOutcomes}
                                                    interval={chartInterval}
                                                />
                                            ) : activeChartTab === 'my-activity' ? (
                                                chartOutcomes.length > 0 ? (
                                                    <UserActivityChart
                                                        outcome={chartOutcomes[0]}
                                                        interval={chartInterval}
                                                    />
                                                ) : (
                                                    <div className="flex items-center justify-center h-full text-muted-foreground">
                                                        Loading activity data...
                                                    </div>
                                                )
                                            ) : isOhlcLoading ? (
                                                <div className="flex items-center justify-center h-full text-muted-foreground animate-pulse">
                                                    <TrendingUp className="w-5 h-5 mr-3" />
                                                    <span>Loading price data...</span>
                                                </div>
                                            ) : (
                                                <PriceChart
                                                    data={ohlcData || []}
                                                    interval={chartInterval}
                                                    isCandlestick={activeChartTab === 'candlestick'}
                                                    onHover={setHoveredOhlc}
                                                    assetLabel={assetInfo?.label}
                                                    targetPrice={targetPrice}
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Outcomes List - hidden for binary markets */}
                                {!isBinaryMain && <div className="rounded-2xl border border-white/5 bg-[#161a24] overflow-hidden shadow-2xl relative">
                                    <>
                                        <div className="grid grid-cols-[1fr_120px_300px] px-8 py-4 border-b border-white/5 text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground/60 bg-[#0e1116]">
                                            <span>Option</span>
                                            <span className="text-right pr-4">Probability</span>
                                            <span></span>
                                        </div>

                                        {outcomesWithLivePrices && outcomesWithLivePrices.length > 0 ? (
                                            <div className="divide-y divide-white/5">
                                                {outcomesWithLivePrices
                                                    .filter((outcome) => {
                                                        const isBinary = outcomes?.length === 2 && !!outcomes?.find(o => o.name === 'Yes');
                                                        if (isBinary && outcome.name === 'No') return false;
                                                        if (outcome.name.startsWith('Person ')) return false;
                                                        if (outcome.name === 'Other') return false;
                                                        return true;
                                                    })
                                                    .sort((a, b) => (b.price || 0) - (a.price || 0))
                                                    .slice(0, isOutcomesExpanded ? undefined : 4)
                                                    .map((outcome) => {
                                                        const isSelected = outcome.id === activeOutcome?.id;
                                                        const originalOutcome = outcomes?.find(o => o.id === outcome.id);
                                                        const currentPrice = outcome.price || 0;
                                                        const originalPrice = originalOutcome?.price || currentPrice;
                                                        const priceChange = currentPrice - originalPrice;
                                                        const priceChangePercent = originalPrice > 0 ? (priceChange / originalPrice) * 100 : 0;
                                                        const isBinaryYes = outcomes?.length === 2 && outcome.name === 'Yes';
                                                        const displayName = isBinaryYes ? market?.title || 'Yes' : outcome.name;

                                                        return (
                                                            <React.Fragment key={outcome.id}>
                                                                <div
                                                                    onClick={() => {
                                                                        setSelectedOutcomeId(outcome.id);
                                                                    }}
                                                                    className={cn(
                                                                        "relative px-8 py-5 transition-all duration-300 cursor-pointer group grid grid-cols-[1fr_minmax(120px,auto)_minmax(280px,auto)] items-center",
                                                                        isSelected ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
                                                                    )}
                                                                >
                                                                    {isSelected && (
                                                                        <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-surge-purple shadow-[0_0_15px_rgba(168,85,247,0.4)]" />
                                                                    )}

                                                                    <div className="flex items-center gap-4 min-w-0">
                                                                        {/* Indicator Dot */}
                                                                        <div className={cn(
                                                                            "w-2 h-2 rounded-full shrink-0",
                                                                            isSelected ? "bg-surge-purple shadow-[0_0_8px_rgba(168,85,247,0.6)]" : "bg-[#2c3036]"
                                                                        )} />

                                                                        <div className="min-w-0">
                                                                            <div className="font-semibold text-[16px] text-foreground tracking-tight truncate leading-tight mb-0.5 group-hover:text-white transition-colors">
                                                                                {displayName}
                                                                            </div>
                                                                            <div className="text-[12px] text-muted-foreground/40 font-medium tracking-wide">
                                                                                ${(originalOutcome?.volume || 0).toLocaleString()} Vol.
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <div className="px-4 w-[140px] shrink-0">
                                                                        <div className="flex items-baseline gap-2 mb-2">
                                                                            <span className="text-[19px] font-bold text-foreground tracking-tighter">
                                                                                {Math.round(currentPrice * 100)}%
                                                                            </span>
                                                                            {priceChangePercent !== 0 && (
                                                                                <div className={cn(
                                                                                    "flex items-center gap-0.5 text-[11px] font-bold shrink-0",
                                                                                    priceChangePercent > 0 ? "text-[#22c55e]" : "text-[#ef4444]"
                                                                                )}>
                                                                                    <span className="text-[9px]">{priceChangePercent > 0 ? '▲' : '▼'}</span>
                                                                                    {Math.abs(priceChange * 100).toFixed(0)}%
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                        <div className="h-[3px] w-full max-w-[90px] bg-white/[0.08] rounded-full overflow-hidden flex shadow-inner">
                                                                            <motion.div
                                                                                layout
                                                                                initial={{ width: 0 }}
                                                                                animate={{ width: `${currentPrice * 100}%` }}
                                                                                transition={{ duration: 0.8, ease: "easeOut" }}
                                                                                className="h-full bg-surge-purple rounded-full shadow-[0_0_12px_rgba(168,85,247,0.5)]"
                                                                            />
                                                                        </div>
                                                                    </div>

                                                                    <div className="flex gap-2.5 justify-end h-full items-center">
                                                                        {(() => {
                                                                            const isYesActive = isSelected && side === 'YES';
                                                                            const isNoActive = isSelected && side === 'NO';
                                                                            const commonBtn = "h-[40px] w-[124px] rounded-xl text-[12px] font-bold tracking-tight transition-all duration-300 border flex items-center justify-center";

                                                                            return tradeType === 'BUY' ? (
                                                                                <>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="sm"
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            setSelectedOutcomeId(outcome.id);
                                                                                            setSide('YES');
                                                                                            setTradeType('BUY');
                                                                                            setLimitPrice(currentPrice.toFixed(3));
                                                                                        }}
                                                                                        className={cn(
                                                                                            commonBtn,
                                                                                            isYesActive
                                                                                                ? "!bg-[#22c55e] border-[#22c55e] !text-[#031A0B] shadow-[0_0_12px_rgba(34,197,94,0.3)] focus:outline-none"
                                                                                                : "bg-[#22c55e]/10 border-[#22c55e]/15 text-[#22c55e] hover:bg-[#22c55e]/20 focus:outline-none"
                                                                                        )}
                                                                                    >
                                                                                        Buy {outcomeLabels['YES'].charAt(0) + outcomeLabels['YES'].slice(1).toLowerCase()} {formatCent(currentPrice, isRecurring)}¢
                                                                                    </Button>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="sm"
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            setSelectedOutcomeId(outcome.id);
                                                                                            setSide('NO');
                                                                                            setTradeType('BUY');
                                                                                            const calculatedNoPrice = outcome.noPrice !== undefined ? outcome.noPrice : (1 - currentPrice);
                                                                                            setLimitPrice(calculatedNoPrice.toFixed(3));
                                                                                        }}
                                                                                        className={cn(
                                                                                            commonBtn,
                                                                                            isNoActive
                                                                                                ? "!bg-[#ef4444] border-[#ef4444] !text-[#031A0B] shadow-[0_0_12px_rgba(239,68,68,0.2)] focus:outline-none"
                                                                                                : "bg-[#ef4444]/10 border-[#ef4444]/15 text-[#ef4444] hover:bg-[#ef4444]/20 focus:outline-none"
                                                                                        )}
                                                                                    >
                                                                                        Buy {outcomeLabels['NO'].charAt(0) + outcomeLabels['NO'].slice(1).toLowerCase()} {formatCent(outcome.noPrice !== undefined ? outcome.noPrice : (1 - currentPrice), isRecurring)}¢
                                                                                    </Button>
                                                                                </>
                                                                            ) : (
                                                                                <>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="sm"
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            setSelectedOutcomeId(outcome.id);
                                                                                            setSide('YES');
                                                                                            setTradeType('SELL');
                                                                                            setLimitPrice(currentPrice.toFixed(3));
                                                                                        }}
                                                                                        className={cn(
                                                                                            commonBtn,
                                                                                            isYesActive
                                                                                                ? "!bg-[#22c55e] border-[#22c55e] !text-[#031A0B] shadow-[0_0_12px_rgba(34,197,94,0.15)] focus:outline-none"
                                                                                                : "bg-[#22c55e]/10 border-[#22c55e]/15 text-[#22c55e] hover:bg-[#22c55e]/20 focus:outline-none"
                                                                                        )}
                                                                                    >
                                                                                        Sell {outcomeLabels['YES'].charAt(0) + outcomeLabels['YES'].slice(1).toLowerCase()} {formatCent(currentPrice, isRecurring)}¢
                                                                                    </Button>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="sm"
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            setSelectedOutcomeId(outcome.id);
                                                                                            setSide('NO');
                                                                                            setTradeType('SELL');
                                                                                            setLimitPrice((1 - currentPrice).toFixed(3));
                                                                                        }}
                                                                                        className={cn(
                                                                                            commonBtn,
                                                                                            isNoActive
                                                                                                ? "!bg-[#ef4444] border-[#ef4444] !text-[#031A0B] shadow-[0_0_12px_rgba(239,68,68,0.15)] focus:outline-none"
                                                                                                : "bg-[#ef4444]/10 border-[#ef4444]/15 text-[#ef4444] hover:bg-[#ef4444]/20 focus:outline-none"
                                                                                        )}
                                                                                    >
                                                                                        Sell {outcomeLabels['NO'].charAt(0) + outcomeLabels['NO'].slice(1).toLowerCase()} {formatCent(1 - currentPrice, isRecurring)}¢
                                                                                    </Button>
                                                                                </>
                                                                            );
                                                                        })()}
                                                                    </div>
                                                                </div>
                                                            </React.Fragment>
                                                        );
                                                    })}
                                            </div>
                                        ) : (
                                            <div className="text-center text-muted-foreground/60 py-12 flex flex-col items-center gap-3">
                                                <ActivityIcon className="w-8 h-8 opacity-20" />
                                                <span className="text-[13px] font-bold">Loading outcomes...</span>
                                            </div>
                                        )}

                                        {(() => {
                                            const allFiltered = outcomesWithLivePrices?.filter(o => {
                                                const isBinary = outcomes?.length === 2 && !!outcomes?.find(ob => ob.name === 'Yes');
                                                if (isBinary && o.name === 'No') return false;
                                                if (o.name.startsWith('Person ')) return false;
                                                if (o.name === 'Other') return false;
                                                return true;
                                            }) || [];

                                            if (allFiltered.length <= 4) return null;

                                            return (
                                                <div
                                                    className="px-6 py-4 bg-white/[0.01] border-t border-white/5 flex items-center justify-between group/more cursor-pointer"
                                                    onClick={() => setIsOutcomesExpanded(!isOutcomesExpanded)}
                                                >
                                                    <button className="flex items-center gap-2 text-[13px] font-bold text-muted-foreground group-hover/more:text-foreground transition-colors">
                                                        <ChevronDown className={cn("w-4 h-4 transition-transform", isOutcomesExpanded ? "rotate-180" : "group-hover/more:rotate-[-5deg]")} />
                                                        {isOutcomesExpanded ? 'View less' : `View more (${allFiltered.length - 4})`}
                                                    </button>
                                                </div>
                                            );
                                        })()}
                                    </>
                                </div>}

                                {/* ── New Section: Resolution Rules (Figma) ── */}
                                <Card className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
                                    <div
                                        className="px-6 py-3 flex items-center justify-between bg-[#161a24] cursor-pointer group"
                                        onClick={() => setIsRulesExpanded(!isRulesExpanded)}
                                    >
                                        <h3 className="text-base font-semibold text-[#B0B8CC] flex items-center gap-2 group-hover:text-foreground transition-colors">
                                            <Icon path={mdiCheckboxMarkedOutline} size={0.8} className="text-surge-purple shrink-0" />
                                            Resolution Rules
                                        </h3>
                                        <ChevronDown className={cn("w-5 h-5 text-muted-foreground/40 transition-transform duration-300", isRulesExpanded ? "rotate-180" : "rotate-0")} />
                                    </div>
                                    <AnimatePresence>
                                        {isRulesExpanded && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: "auto", opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.3, ease: "easeInOut" }}
                                            >
                                                <div className="p-4 space-y-3 pt-0 border-t border-white/[0.03]">
                                                    {/* Status Banner */}
                                                    <div className="bg-[#f0a500]/10 border border-[#f0a500]/20 rounded-xl px-4 py-3 flex items-center gap-3 mt-3">
                                                        <div className="w-2.5 h-2.5 rounded-full bg-[#f0a500] shrink-0" />
                                                        <span className="text-sm">⌛</span>
                                                        <span className="text-[13px] text-[#f0a500]">
                                                            Market is active — resolves by {market.endDate ? new Date(market.endDate).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' }) : 'TBD'} at 11:59 PM ET
                                                        </span>
                                                    </div>

                                                    {/* Rule Conditions (Parsed) */}
                                                    {(() => {
                                                        const rules = market.rules || '';
                                                        const yesPart = rules.match(/Resolves YES if (.*?)(?=\. Resolves NO|$)/i)?.[1] || market.description;
                                                        const noPart = rules.match(/Resolves NO if (.*?)(?=\.|$)/i)?.[1] || "no such price is reached by the deadline, or if the market is closed early without the threshold being met.";

                                                        return (
                                                            <div className="space-y-3">
                                                                <div className="bg-[#0e1116] border border-white/5 rounded-xl p-4 flex items-start gap-3">
                                                                    <div className="w-5 h-5 rounded-full border border-surge-green/30 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_10px_rgba(59,159,98,0.1)]">
                                                                        <span className="text-[10px] text-surge-green leading-none">✓</span>
                                                                    </div>
                                                                    <div className="text-[13px] text-muted-foreground leading-relaxed">
                                                                        Resolves <span className="text-surge-green font-bold">YES</span> if {yesPart}
                                                                    </div>
                                                                </div>
                                                                <div className="bg-[#0e1116] border border-white/5 rounded-xl p-4 flex items-start gap-3">
                                                                    <div className="w-5 h-5 rounded-full border border-surge-red/30 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_10px_rgba(226,41,63,0.1)]">
                                                                        <span className="text-[10px] text-surge-red leading-none">✕</span>
                                                                    </div>
                                                                    <div className="text-[13px] text-muted-foreground leading-relaxed">
                                                                        Resolves <span className="text-surge-red font-bold">NO</span> if {noPart}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}

                                                    {market.resolutionSource && (
                                                        <div className="pt-2">
                                                            <div className="text-[12px] italic text-muted-foreground/40">
                                                                Resolution source: {market.resolutionSource}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </Card>

                                {/* ── New Section: Order Book (Figma) ── */}
                                <Card className="bg-[#161a24] border-white/[0.03] rounded-2xl overflow-hidden shadow-2xl">
                                    <div className="px-6 py-4 border-b border-white/[0.03] flex items-center justify-between">
                                        <h3 className="text-base font-semibold text-[#B0B8CC] flex items-center gap-2">
                                            Order Book
                                        </h3>
                                        <div className="flex bg-[#0e1116] p-1 rounded-xl border border-[#2a2e33]/80 shadow-inner">
                                            <button
                                                onClick={() => setOrderBookSide('YES')}
                                                className={cn(
                                                    "text-[11px] font-black px-5 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border",
                                                    orderBookSide === 'YES'
                                                        ? "bg-[#061a11] text-[#22c55e] border-[#22c55e]/20 shadow-[0_0_15px_rgba(34,197,94,0.1)]"
                                                        : "text-muted-foreground/30 hover:text-foreground/60 border-transparent"
                                                )}
                                            >
                                                {outcomeLabels['YES']}
                                            </button>
                                            <button
                                                onClick={() => setOrderBookSide('NO')}
                                                className={cn(
                                                    "text-[11px] font-black px-5 py-2 rounded-md transition-all duration-300 uppercase tracking-widest outline-none border",
                                                    orderBookSide === 'NO'
                                                        ? "bg-[#1a0606] text-[#ef4444] border-[#ef4444]/20 shadow-[0_0_15px_rgba(239,68,68,0.1)]"
                                                        : "text-muted-foreground/30 hover:text-foreground/60 border-transparent"
                                                )}
                                            >
                                                {outcomeLabels['NO']}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="p-0">
                                        {activeOutcome?.clobTokenId ? (
                                            <OrderBook tokenId={activeOutcome.clobTokenId} side={orderBookSide} isRecurring={isRecurring} />
                                        ) : (
                                            <div className="p-8 text-center text-muted-foreground/40 italic text-[13px]">
                                                No order book available for this outcome
                                            </div>
                                        )}
                                    </div>
                                </Card>

                            </> // end !isRecurring standard sections
                        )}

                        {/* Comment Section — always shown */}
                        <CommentSection
                            marketId={market.id}
                            eventId={market.eventId || market.id}
                            commentCount={market.commentCount}
                            liquidity={market.liquidity}
                            clobTokenIds={market.clobTokenIds}
                            conditionId={market.conditionId}
                            activeClobTokenId={activeOutcome?.clobTokenId}
                            activeNoTokenId={(activeOutcome as any)?.clobTokenIdNo}
                            activeOutcome={activeOutcome}
                            traderCount={market.traderCount}
                            outcomeLabels={outcomeLabels}
                        />

                        {/* Your Positions */}
                        <YourPositions
                            positions={calculatedPositions || []}
                            optimisticPositions={optimisticPositions}
                            marketId={marketId}
                            conditionId={market?.conditionId}
                            eventId={market?.id}
                            yesPrice={yesPrice}
                            noPrice={noPrice}
                            isConnected={!!address}
                            isLoading={isPositionsLoading}
                            outcomeLabels={outcomeLabels}
                            onSell={(s) => {
                                setSide(s);
                                setTradeType('SELL');
                                setSellStep('input');
                            }}
                        />
                    </div >

                    {/* Right Column */}
                    {/* Right Column */}
                    <div className="w-full lg:w-[340px] xl:w-[350px] shrink-0 space-y-6 sticky top-[100px] h-fit max-h-[calc(100vh-100px)] overflow-y-auto no-scrollbar pb-10 z-30">
                        {isResolved ? (
                            <MarketOutcomeCard
                                market={market}
                                outcome={finalOutcome || 'Pending'}
                            />
                        ) : (
                            <Card className="border-[#2D2D2D]/60 shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[16px]">
                                {/* Figma Header: Buy/Sell Tabs + Market Dropdown */}
                                <div className="px-5 pt-4 pb-0 bg-[#0e1116] border-b border-[#2D2D2D]/30">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-6">
                                            {/* Tabs hidden during Confirm/Success Sell flow */}
                                            {!(tradeType === 'SELL' && sellStep !== 'input') ? (
                                                <>
                                                    <button
                                                        className={cn(
                                                            "pb-2 text-[15px] font-bold transition-all transition-colors duration-200 relative",
                                                            tradeType === 'BUY' ? "text-[#C084FC]" : "text-[#71717A] hover:text-white"
                                                        )}
                                                        onClick={() => {
                                                            setTradeType('BUY');
                                                            setShares('');
                                                            setMarketAmount('');
                                                        }}
                                                    >
                                                        Buy
                                                        {tradeType === 'BUY' && (
                                                            <motion.div
                                                                layoutId="activeTab"
                                                                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#C084FC]"
                                                            />
                                                        )}
                                                    </button>
                                                    <button
                                                        className={cn(
                                                            "pb-2 text-[15px] font-bold transition-all transition-colors duration-200 relative",
                                                            tradeType === 'SELL' ? "text-[#ef4444]" : "text-[#71717A] hover:text-white"
                                                        )}
                                                        onClick={() => {
                                                            setTradeType('SELL');
                                                            setSellStep('input');
                                                        }}
                                                    >
                                                        Sell
                                                        {tradeType === 'SELL' && (
                                                            <motion.div
                                                                layoutId="activeTab"
                                                                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ef4444]"
                                                            />
                                                        )}
                                                    </button>
                                                </>
                                            ) : (
                                                <div className="h-8" /> /* Maintain height */
                                            )}
                                        </div>
                                        <div className="relative mb-3">
                                            {/* Order Type hidden during Confirm/Success Sell flow */}
                                            {!(tradeType === 'SELL' && sellStep !== 'input') && (
                                                <>
                                                    <button
                                                        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0e1116] border border-[#262d3f] text-[13px] font-medium text-[#A1A1AA] hover:text-white transition-colors"
                                                        onClick={() => setShowOrderTypeMenu(!showOrderTypeMenu)}
                                                    >
                                                        {orderType}
                                                        <ChevronDown size={14} className={cn("transition-transform", showOrderTypeMenu && "rotate-180")} />
                                                    </button>
                                                    <AnimatePresence>
                                                        {showOrderTypeMenu && (
                                                            <motion.div
                                                                initial={{ opacity: 0, y: 5 }}
                                                                animate={{ opacity: 1, y: 0 }}
                                                                exit={{ opacity: 0, y: 5 }}
                                                                className="absolute top-10 right-0 w-[120px] bg-[#0e1116] border border-[#262d3f] rounded-lg shadow-xl py-1 z-50 overflow-hidden"
                                                            >
                                                                {(['Market', 'Limit'] as const).map((type) => (
                                                                    <button
                                                                        key={type}
                                                                        className="w-full text-left px-4 py-2 text-[13px] font-medium text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E] transition-colors"
                                                                        onClick={() => {
                                                                            setOrderType(type);
                                                                            setShowOrderTypeMenu(false);
                                                                        }}
                                                                    >
                                                                        {type}
                                                                    </button>
                                                                ))}
                                                            </motion.div>
                                                        )}
                                                    </AnimatePresence>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="p-5 space-y-5">
                                    {tradeType === 'SELL' && sellStep === 'confirm' && (
                                        /* Figma: Confirm Order Screen */
                                        <div className="space-y-6">
                                            <div className="flex items-center justify-between -mx-5 px-5 pb-4 border-b border-[#2D2D2D]/30 pt-1">
                                                <button
                                                    onClick={() => setSellStep('input')}
                                                    className="flex items-center gap-2 text-[14px] font-bold text-[#71717A] hover:text-white transition-colors"
                                                >
                                                    <ChevronLeft size={16} />
                                                    Edit
                                                </button>
                                                <span className="text-[15px] font-bold text-white">Confirm Order</span>
                                                <div className="w-10" /> {/* Spacer */}
                                            </div>

                                            <div className="flex gap-2">
                                                <div className="px-3 py-1.5 bg-[#A855F7]/10 border border-[#A855F7]/30 rounded-full text-[12px] font-bold text-[#A855F7]">
                                                    {orderType} Sell
                                                </div>
                                                <div className={cn(
                                                    "px-3 py-1.5 border rounded-full text-[12px] font-bold",
                                                    side === 'YES' ? "bg-[#22C55E]/10 border-[#22C55E]/30 text-[#22C55E]" : "bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]"
                                                )}>
                                                    {outcomeLabels[side]}
                                                </div>
                                            </div>

                                            <div className="space-y-4 pt-2">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Sell shares</span>
                                                    <span className="text-[14px] text-white font-bold">{parseFloat(shares || '0').toLocaleString()} {outcomeLabels[side]}</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Avg buy price</span>
                                                    <span className="text-[14px] text-white font-bold">{formatCent(parseFloat(activePosition?.avgPrice || '0'), isRecurring)}¢</span>
                                                </div>
                                                {orderType === 'Limit' && (
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[14px] text-[#71717A] font-medium">Limit sell price</span>
                                                        <span className="text-[14px] text-white font-bold">{formatCent(parseFloat(limitPrice || '0'), isRecurring)}¢</span>
                                                    </div>
                                                )}
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Expected proceeds</span>
                                                    <span className="text-[14px] text-white font-bold">${(parseFloat(shares || '0') * (orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'))).toFixed(2)}</span>
                                                </div>

                                                <div className="pt-4 border-t border-[#2D2D2D]/30 flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Realized P&L</span>
                                                    <span className={cn(
                                                        "text-[14px] font-bold",
                                                        (() => {
                                                            const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                            const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                            return sellP >= avgP ? "text-[#22c55e]" : "text-[#ef4444]";
                                                        })()
                                                    )}>
                                                        {(() => {
                                                            const s = parseFloat(shares || '0');
                                                            const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                            const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                            const pnl = (sellP - avgP) * s;
                                                            const pnlPct = avgP > 0 ? ((sellP - avgP) / avgP) * 100 : 0;
                                                            return `${pnl >= 0 ? '+' : ''}${formatCurrency(pnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`;
                                                        })()}
                                                    </span>
                                                </div>
                                            </div>

                                            {orderType === 'Limit' && (
                                                <div className="bg-[#f0a500]/5 border border-[#f0a500]/20 rounded-xl p-4 flex items-start gap-3">
                                                    <AlertCircle className="w-4 h-4 text-[#f0a500] shrink-0 mt-0.5" />
                                                    <p className="text-[13px] text-[#f0a500] leading-relaxed">
                                                        Limit orders fill only when the market reaches your price.
                                                    </p>
                                                </div>
                                            )}

                                            <div className="pt-2 flex flex-col gap-3">
                                                <Button
                                                    onClick={handleTradeClick}
                                                    disabled={isSubmitting}
                                                    className="w-full h-[54px] bg-[#A855F7] hover:bg-[#9333EA] text-white text-[15px] font-bold rounded-xl shadow-[0_4px_20px_rgba(168,85,247,0.3)] flex items-center justify-center gap-2 group"
                                                >
                                                    {isSubmitting ? 'Signing...' : 'Confirm Sell'}
                                                    {!isSubmitting && <motion.span animate={{ x: [0, 4, 0] }} transition={{ repeat: Infinity, duration: 1.5 }}>→</motion.span>}
                                                </Button>
                                                <p className="text-center text-[11px] text-[#71717A]">
                                                    By confirming you agree to SURGE's <a href="#" className="text-white/60 underline">Terms of Use</a>
                                                </p>
                                            </div>
                                        </div>
                                    )}

                                    {tradeType === 'SELL' && sellStep === 'success' && (
                                        /* Figma: Success State Screen */
                                        <div className="flex flex-col items-center py-4 space-y-6">
                                            <div className="w-[60px] h-[60px] rounded-full bg-[#A855F7]/20 border border-[#A855F7]/40 flex items-center justify-center shadow-[0_0_30px_rgba(168,85,247,0.2)]">
                                                <motion.div
                                                    initial={{ scale: 0 }}
                                                    animate={{ scale: 1 }}
                                                    transition={{ type: "spring", stiffness: 200, damping: 10 }}
                                                >
                                                    <Icon path={mdiCheckboxMarkedOutline} size={1.5} className="text-[#A855F7]" />
                                                </motion.div>
                                            </div>

                                            <div className="text-center space-y-1">
                                                <h2 className="text-[20px] font-bold text-white tracking-tight">Position Sold!</h2>
                                                <p className="text-[14px] text-[#71717A]">Sold {shares} {outcomeLabels[side]} shares</p>
                                            </div>

                                            <div className="w-full space-y-4 pt-4 border-t border-[#2D2D2D]/30">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Shares sold</span>
                                                    <span className="text-[14px] text-white font-bold">{parseFloat(shares || '0').toLocaleString()} {outcomeLabels[side]}</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Avg exit price</span>
                                                    <span className="text-[14px] text-white font-bold">{formatCent(orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'), isRecurring)}¢</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Proceeds</span>
                                                    <span className="text-[14px] text-white font-bold">${(parseFloat(shares || '0') * (orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'))).toFixed(2)}</span>
                                                </div>
                                                <div className="pt-4 border-t border-[#2D2D2D]/30 flex items-center justify-between">
                                                    <span className="text-[14px] text-[#71717A] font-medium">Realized P&L</span>
                                                    <span className={cn(
                                                        "text-[14px] font-bold",
                                                        (() => {
                                                            const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                            const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                            return sellP >= avgP ? "text-[#22c55e]" : "text-[#ef4444]";
                                                        })()
                                                    )}>
                                                        {(() => {
                                                            const s = parseFloat(shares || '0');
                                                            const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                            const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                            const pnl = (sellP - avgP) * s;
                                                            const pnlPct = avgP > 0 ? ((sellP - avgP) / avgP) * 100 : 0;
                                                            return `${pnl >= 0 ? '+' : ''}${formatCurrency(pnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`;
                                                        })()}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 gap-3 w-full pt-4">
                                                <Button
                                                    variant="outline"
                                                    onClick={() => navigate('/portfolio')}
                                                    className="h-[48px] border-[#2D2D2D] hover:bg-white/5 text-white font-bold rounded-xl"
                                                >
                                                    View Portfolio
                                                </Button>
                                                <Button
                                                    onClick={handleResetTrade}
                                                    className="h-[48px] bg-[#A855F7] hover:bg-[#9333EA] text-white font-bold rounded-xl shadow-[0_4px_15px_rgba(168,85,247,0.2)]"
                                                >
                                                    New Trade
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                    {tradeType === 'BUY' ? (
                                        /* Figma Section: YES/NO cards (Buy Perspective) */
                                        <div className="grid grid-cols-2 gap-3">
                                            <button
                                                onClick={() => handleSelectSide('YES')}
                                                className={cn(
                                                    "relative flex flex-col items-start p-3 rounded-xl transition-all border overflow-hidden h-[95px]",
                                                    side === 'YES'
                                                        ? "bg-[#172b29] border-[#22c55e] shadow-[0_0_20px_rgba(34,197,94,0.15)]"
                                                        : "bg-[#161a24] border-[#2D2D2D]/60 hover:bg-[#1C1C21]"
                                                )}
                                            >
                                                <span className={cn("text-[10px] font-bold uppercase tracking-[0.08em] mb-1", side === 'YES' ? "text-[#22C55E]" : "text-[#71717A]")}>{isRecurring ? 'TRADE ' + outcomeLabels['YES'] : outcomeLabels['YES']}</span>
                                                <div className="flex flex-col items-start mb-2">
                                                    <span className={cn("text-[26px] font-bold leading-none tracking-tight", side === 'YES' ? "text-[#22C55E]" : "text-[#F4F4F5]")}>
                                                        {roundedYes}¢
                                                    </span>
                                                    <span className="text-[11px] font-medium text-[#71717A] mt-1 italic opacity-80">
                                                        {orderType === 'Limit' ? 'limit price' : 'per share'}
                                                    </span>
                                                </div>
                                                {side === 'YES' && (
                                                    <div className="absolute bottom-2 left-4 right-4 h-[3px] bg-[#2D2D2D]/30 rounded-full overflow-hidden">
                                                        <motion.div
                                                            initial={{ width: 0 }}
                                                            animate={{ width: `${yesPrice * 100}%` }}
                                                            className="h-full bg-gradient-to-r from-[#22C55E]/40 to-[#22C55E] rounded-full"
                                                        />
                                                    </div>
                                                )}
                                            </button>

                                            <button
                                                onClick={() => handleSelectSide('NO')}
                                                className={cn(
                                                    "relative flex flex-col items-start p-3 rounded-xl transition-all border overflow-hidden h-[95px]",
                                                    side === 'NO'
                                                        ? "bg-[#2c1e27] border-[#ef4444] shadow-[0_0_20px_rgba(239,68,68,0.15)]"
                                                        : "bg-[#161a24] border-[#2D2D2D]/60 hover:bg-[#1C1C21]"
                                                )}
                                            >
                                                <span className={cn("text-[10px] font-bold uppercase tracking-[0.08em] mb-1", side === 'NO' ? "text-[#EF4444]" : "text-[#71717A]")}>{isRecurring ? 'TRADE ' + outcomeLabels['NO'] : outcomeLabels['NO']}</span>
                                                <div className="flex flex-col items-start mb-2">
                                                    <span className={cn("text-[26px] font-bold leading-none tracking-tight", side === 'NO' ? "text-[#EF4444]" : "text-[#F4F4F5]")}>
                                                        {roundedNo}¢
                                                    </span>
                                                    <span className="text-[11px] font-medium text-[#71717A] mt-1 italic opacity-80">
                                                        {orderType === 'Limit' ? 'limit price' : 'per share'}
                                                    </span>
                                                </div>
                                                {side === 'NO' && (
                                                    <div className="absolute bottom-2 left-4 right-4 h-[3px] bg-[#2D2D2D]/30 rounded-full overflow-hidden">
                                                        <motion.div
                                                            initial={{ width: 0 }}
                                                            animate={{ width: `${noPrice * 100}%` }}
                                                            className="h-full bg-gradient-to-r from-[#EF4444]/40 to-[#EF4444] rounded-full"
                                                        />
                                                    </div>
                                                )}
                                            </button>
                                        </div>
                                    ) : sellStep === 'input' ? (
                                        /* Figma Section: YES/NO cards (Sell Perspective) */
                                        <div className="grid grid-cols-2 gap-3 mb-3">
                                            <button
                                                onClick={() => handleSelectSide('YES')}
                                                className={cn(
                                                    "relative flex flex-col items-center justify-center py-2.5 rounded-xl transition-all border font-bold uppercase tracking-[0.08em] text-[13px]",
                                                    side === 'YES'
                                                        ? "bg-[#172b29] border-[#22c55e] text-[#22c55e] shadow-[0_0_15px_rgba(34,197,94,0.1)]"
                                                        : "bg-[#161a24] border-[#2D2D2D]/60 text-[#71717A] hover:text-white"
                                                )}
                                            >
                                                {isRecurring ? 'Trade ' + outcomeLabels['YES'].charAt(0) + outcomeLabels['YES'].slice(1).toLowerCase() : outcomeLabels['YES']}
                                            </button>

                                            <button
                                                onClick={() => handleSelectSide('NO')}
                                                className={cn(
                                                    "relative flex flex-col items-center justify-center py-2.5 rounded-xl transition-all border font-bold uppercase tracking-[0.08em] text-[13px]",
                                                    side === 'NO'
                                                        ? "bg-[#2c1e27] border-[#ef4444] text-[#ef4444] shadow-[0_0_15px_rgba(239,68,68,0.1)]"
                                                        : "bg-[#161a24] border-[#2D2D2D]/60 text-[#71717A] hover:text-white"
                                                )}
                                            >
                                                {isRecurring ? 'Trade ' + outcomeLabels['NO'].charAt(0) + outcomeLabels['NO'].slice(1).toLowerCase() : outcomeLabels['NO']}
                                            </button>
                                        </div>
                                    ) : null}

                                    {/* Figma Section: Holdings Card (Sell Only - Input Step) */}
                                    {tradeType === 'SELL' && sellStep === 'input' && activePosition && (
                                        <div className={cn(
                                            "rounded-xl p-4 border transition-all relative overflow-hidden",
                                            side === 'YES' ? "bg-[#16201a] border-[#22c55e]/20" : "bg-[#201616] border-[#ef4444]/20"
                                        )}>
                                            <div className="flex items-center justify-between mb-5 relative z-10">
                                                <div className="flex items-center gap-2">
                                                    <div className={cn("w-2 h-2 rounded-full", side === 'YES' ? "bg-[#22c55e] shadow-[0_0_8px_#22c55e]" : "bg-[#ef4444] shadow-[0_0_8px_#ef4444]")} />
                                                    <span className="text-[14px] font-bold text-white tracking-tight">
                                                        {parseFloat(activePosition.size).toLocaleString()} {outcomeLabels[side]} shares
                                                    </span>
                                                </div>
                                                <span className={cn(
                                                    "text-[12px] font-bold px-1.5 py-0.5 rounded",
                                                    (parseFloat(activePosition.cashPnl) || 0) >= 0 ? "text-[#22c55e] bg-[#22c55e]/5" : "text-[#ef4444] bg-[#ef4444]/5"
                                                )}>
                                                    {formatPercent((parseFloat(activePosition.cashPnl) / (parseFloat(activePosition.size) * parseFloat(activePosition.avgPrice)) * 100) || 0)}
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 relative z-10">
                                                <div className="flex flex-col">
                                                    <span className={cn(
                                                        "text-[10px] font-bold uppercase tracking-widest mb-1.5",
                                                        side === 'YES' ? "text-[#22c55e]/50" : "text-[#ef4444]/50"
                                                    )}>Avg Price</span>
                                                    <span className="text-[15px] font-bold text-[#A1A1AA]">{formatCent(parseFloat(activePosition.avgPrice), isRecurring)}¢</span>
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className={cn(
                                                        "text-[10px] font-bold uppercase tracking-widest mb-1.5",
                                                        side === 'YES' ? "text-[#22c55e]/50" : "text-[#ef4444]/50"
                                                    )}>Now</span>
                                                    <span className="text-[15px] font-bold text-white">{displayCent}¢</span>
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className={cn(
                                                        "text-[10px] font-bold uppercase tracking-widest mb-1.5",
                                                        side === 'YES' ? "text-[#22c55e]/50" : "text-[#ef4444]/50"
                                                    )}>Unrealized</span>
                                                    <span className={cn(
                                                        "text-[15px] font-bold",
                                                        (parseFloat(activePosition.cashPnl) || 0) >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"
                                                    )}>
                                                        {parseFloat(activePosition.cashPnl) >= 0 ? '+' : ''}{formatCurrency(parseFloat(activePosition.cashPnl))}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {tradeType === 'SELL' && sellStep === 'input' && !activePosition && !isPositionsLoading && (
                                        <div className="rounded-xl p-4 bg-[#1A1A1E] border border-[#2D2D2D]/60 text-center">
                                            <span className="text-[13px] font-medium text-[#71717A]">You don't own any {outcomeLabels[side]} shares</span>
                                        </div>
                                    )}

                                    {/* Figma Section: AMOUNT & Quick Actions Container */}
                                    <div className="space-y-4">
                                        {tradeType === 'BUY' && (
                                            <>
                                                {orderType === 'Market' && (
                                                    <div className="space-y-4">
                                                        <div className="flex items-center justify-between px-1">
                                                            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">Amount</span>
                                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#71717A]">
                                                                <span className="tracking-widest uppercase opacity-60">Bal:</span>
                                                                <span className="text-[#E4E4E7] font-semibold text-[12px]">${(trading.balance || 0).toLocaleString()}</span>
                                                            </div>
                                                        </div>

                                                        <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl px-4 py-3.5 flex items-center justify-between group focus-within:border-[#A855F7]/40 focus-within:shadow-[0_0_15px_rgba(168,85,247,0.05)] transition-all">
                                                            <div className="flex items-center gap-2 w-full">
                                                                <span className="text-[20px] font-semibold text-[#71717A] mb-0.5">$</span>
                                                                <input
                                                                    type="text"
                                                                    className="bg-transparent border-none outline-none text-[24px] font-semibold text-[#F4F4F5] w-full p-0 leading-none placeholder:text-[#27272A] tracking-tight"
                                                                    placeholder="0"
                                                                    value={marketAmount}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value.replace(/[^0-9.]/g, '');
                                                                        setMarketAmount(val);
                                                                        if (displayPrice > 0) {
                                                                            const s = (parseFloat(val || '0') / displayPrice).toFixed(2);
                                                                            setShares(s);
                                                                        }
                                                                    }}
                                                                />
                                                            </div>
                                                            <button
                                                                onClick={() => {
                                                                    const max = trading.balance?.toString() || '0';
                                                                    setMarketAmount(max);
                                                                    if (displayPrice > 0) {
                                                                        setShares((parseFloat(max) / displayPrice).toFixed(2));
                                                                    }
                                                                }}
                                                                className="text-[12px] font-bold text-[#A855F7] uppercase tracking-widest hover:text-[#C084FC] transition-colors ml-4"
                                                            >
                                                                Max
                                                            </button>
                                                        </div>

                                                        <div className="grid grid-cols-4 gap-2.5">
                                                            {['10', '50', '100', '500'].map(val => (
                                                                <button
                                                                    key={val}
                                                                    onClick={() => {
                                                                        setMarketAmount(val);
                                                                        if (displayPrice > 0) {
                                                                            setShares((parseFloat(val) / displayPrice).toFixed(2));
                                                                        }
                                                                    }}
                                                                    className="py-2.5 bg-[#1A1A1E] border border-[#262d3f] rounded-lg text-[13px] font-bold text-[#A1A1AA] hover:text-white hover:bg-[#202025] hover:border-[#3F3F46] transition-all shadow-sm"
                                                                >
                                                                    ${val}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {orderType === 'Limit' && (
                                                    <div className="space-y-6">
                                                        {/* Limit Price Stepper */}
                                                        <div className="space-y-3">
                                                            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A] px-1">Limit Price</span>
                                                            <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl p-1 flex items-center justify-between shadow-inner">
                                                                <button
                                                                    onClick={() => setLimitPrice(prev => Math.max(0.01, parseFloat(prev) - 0.01).toFixed(2))}
                                                                    className="w-10 h-10 flex items-center justify-center text-[#71717A] hover:text-white hover:bg-white/5 rounded-lg transition-all active:scale-95"
                                                                >
                                                                    <Minus size={20} strokeWidth={2.5} />
                                                                </button>
                                                                <div className="flex items-baseline gap-1 cursor-text" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement)?.focus()}>
                                                                    <input
                                                                        type="text"
                                                                        placeholder="0"
                                                                        value={limitPrice ? (parseFloat(limitPrice) * 100).toFixed(0) : ''}
                                                                        onFocus={(e) => e.target.select()}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value.replace(/[^0-9]/g, '');
                                                                            setLimitPrice(val ? (parseFloat(val) / 100).toFixed(2) : '');
                                                                        }}
                                                                        className="bg-transparent border-none outline-none text-[24px] font-semibold text-white w-16 text-center p-0 leading-none tracking-tight"
                                                                    />
                                                                    <span className="text-[20px] font-bold text-white/40">¢</span>
                                                                </div>
                                                                <button
                                                                    onClick={() => setLimitPrice(prev => Math.min(0.99, parseFloat(prev || '0') + 0.01).toFixed(2))}
                                                                    className="w-10 h-10 flex items-center justify-center text-[#71717A] hover:text-white hover:bg-white/5 rounded-lg transition-all active:scale-95"
                                                                >
                                                                    <Plus size={20} strokeWidth={2.5} />
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {/* Shares Input */}
                                                        <div className="space-y-3">
                                                            <div className="flex items-center justify-between px-1">
                                                                <span className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">Shares</span>
                                                                <span className="text-[10px] font-semibold text-[#71717A] uppercase opacity-40 tracking-widest">Max: {maxShares.toLocaleString()}</span>
                                                            </div>
                                                            <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl px-4 py-3.5 flex items-center justify-between group focus-within:border-[#A855F7]/40 transition-all">
                                                                <input
                                                                    type="text"
                                                                    className="bg-transparent border-none outline-none text-[24px] font-semibold text-[#F4F4F5] w-full p-0 leading-none placeholder:text-[#27272A] tracking-tight"
                                                                    placeholder="0"
                                                                    value={shares}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value.replace(/[^0-9]/g, '');
                                                                        setShares(val);
                                                                    }}
                                                                />
                                                            </div>
                                                            <div className="grid grid-cols-4 gap-2">
                                                                {[-100, -10, 10, 100].map(val => (
                                                                    <button
                                                                        key={val}
                                                                        onClick={() => setShares(prev => Math.max(0, parseInt(prev || '0') + val).toString())}
                                                                        className="py-2.5 bg-[#1A1A1E] border border-[#262d3f] rounded-lg text-[13px] font-bold text-[#A1A1AA] hover:text-white hover:bg-[#202025] transition-all"
                                                                    >
                                                                        {val > 0 ? `+${val}` : val}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                            {/* Set Expiration Toggle */}
                                                            <div className="space-y-3">
                                                                <div className="py-4 border-y border-[#262d3f] flex items-center justify-between mt-2 mb-2 px-1">
                                                                    <span className="text-[14px] font-medium text-[#71717A]">Set Expiration</span>
                                                                    <button
                                                                        onClick={() => setIsExpirationEnabled(!isExpirationEnabled)}
                                                                        className={cn(
                                                                            "w-10 h-5 rounded-full transition-colors relative",
                                                                            isExpirationEnabled ? "bg-[#3B82F6]" : "bg-[#27272A]"
                                                                        )}
                                                                    >
                                                                        <div
                                                                            className={cn(
                                                                                "absolute top-1 w-3 h-3 bg-white rounded-full transition-all duration-200 shadow-sm",
                                                                                isExpirationEnabled ? "left-6" : "left-1"
                                                                            )}
                                                                        />
                                                                    </button>
                                                                </div>

                                                                <AnimatePresence>
                                                                    {isExpirationEnabled && (
                                                                        <motion.div
                                                                            initial={{ height: 0, opacity: 0 }}
                                                                            animate={{ height: 'auto', opacity: 1 }}
                                                                            exit={{ height: 0, opacity: 0 }}
                                                                            className="overflow-visible"
                                                                        >
                                                                            <div className="relative pb-1">
                                                                                <button
                                                                                    onClick={() => setIsExpirationDropdownOpen(!isExpirationDropdownOpen)}
                                                                                    className="w-full bg-[#0e1116] border border-[#262d3f] rounded-xl px-4 py-3.5 flex items-center justify-between text-[#F4F4F5] hover:border-[#3B82F6]/40 transition-all focus:outline-none"
                                                                                >
                                                                                    <span className={cn("text-[14px] font-bold", isExpirationDropdownOpen ? "text-[#3B82F6]" : "text-[#71717A]")}>
                                                                                        {expirationOption}
                                                                                    </span>
                                                                                    <ChevronDown
                                                                                        size={18}
                                                                                        className={cn("text-[#71717A] transition-transform duration-200", isExpirationDropdownOpen && "rotate-180")}
                                                                                    />
                                                                                </button>

                                                                                <AnimatePresence>
                                                                                    {isExpirationDropdownOpen && (
                                                                                        <motion.div
                                                                                            initial={{ opacity: 0, y: -10, scale: 0.98 }}
                                                                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                                                                            exit={{ opacity: 0, y: -5, scale: 0.98 }}
                                                                                            className="absolute bottom-full mb-2 left-0 right-0 bg-[#0e1116] border border-[#262d3f] rounded-[16px] shadow-2xl py-2 z-[60] overflow-hidden"
                                                                                        >
                                                                                            {['5m', '1h', '12h', '24h', 'End of day', 'Custom'].map((opt) => (
                                                                                                <button
                                                                                                    key={opt}
                                                                                                    onClick={() => {
                                                                                                        setExpirationOption(opt);
                                                                                                        setIsExpirationDropdownOpen(false);
                                                                                                    }}
                                                                                                    className={cn(
                                                                                                        "w-full text-left px-5 py-3 text-[14px] font-bold transition-colors",
                                                                                                        expirationOption === opt
                                                                                                            ? "text-white bg-[#3B82F6]/10"
                                                                                                            : "text-[#71717A] hover:text-[#F4F4F5] hover:bg-[#1A1E26]"
                                                                                                    )}
                                                                                                >
                                                                                                    {opt}
                                                                                                </button>
                                                                                            ))}
                                                                                        </motion.div>
                                                                                    )}
                                                                                </AnimatePresence>
                                                                            </div>
                                                                        </motion.div>
                                                                    )}
                                                                </AnimatePresence>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </>
                                        )}

                                        {tradeType === 'SELL' && sellStep === 'input' && (
                                            <div className="space-y-4">
                                                <div className="flex items-center justify-between px-1">
                                                    <span className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">Sell Amount</span>
                                                    {activePosition && (
                                                        <div className="text-[11px] font-semibold text-[#71717A]">
                                                            <span className="uppercase tracking-widest opacity-60">
                                                                {sellPercentage > 0 ? `${sellPercentage}% of position` : ''}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl px-4 py-3.5 flex items-center justify-between group focus-within:border-[#ef4444]/40 transition-all">
                                                    <input
                                                        type="text"
                                                        className="bg-transparent border-none outline-none text-[24px] font-semibold text-[#F4F4F5] w-full p-0 leading-none placeholder:text-[#27272A] tracking-tight"
                                                        placeholder="0"
                                                        value={shares}
                                                        onChange={(e) => {
                                                            const val = e.target.value.replace(/[^0-9.]/g, '');
                                                            setShares(val);
                                                            setSellPercentage(0);
                                                            setMarketAmount((parseFloat(val || '0') * displayPrice).toFixed(2));
                                                        }}
                                                    />
                                                    <span className="text-[14px] font-medium text-[#71717A] ml-2">shares</span>
                                                </div>

                                                <div className="grid grid-cols-4 gap-2">
                                                    {[25, 50, 75, 100].map(pct => (
                                                        <button
                                                            onClick={() => {
                                                                setSellPercentage(pct);
                                                                if (activePosition) {
                                                                    const s = (parseFloat(activePosition.size) * (pct / 100)).toFixed(2);
                                                                    setShares(s);
                                                                    setMarketAmount((parseFloat(s) * displayPrice).toFixed(2));
                                                                }
                                                            }}
                                                            className={cn(
                                                                "py-2.5 border rounded-lg text-[13px] font-bold transition-all",
                                                                sellPercentage === pct
                                                                    ? "bg-[#0e1116] border-[#A855F7] text-[#A855F7]"
                                                                    : "bg-[#0e1116] border-[#262d3f] text-[#71717A] hover:text-white"
                                                            )}
                                                        >
                                                            {pct}%
                                                        </button>
                                                    ))}
                                                </div>

                                                {orderType === 'Limit' && (
                                                    <div className="space-y-4 pt-2">
                                                        <div className="space-y-3">
                                                            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A] px-1">Limit Sell Price</span>
                                                            <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl p-1 flex items-center justify-between shadow-inner">
                                                                <button
                                                                    onClick={() => setLimitPrice(prev => Math.max(0.001, parseFloat(prev) - 0.001).toFixed(3))}
                                                                    className="w-10 h-10 flex items-center justify-center text-[#71717A] hover:text-white transition-colors"
                                                                >
                                                                    <Minus size={18} />
                                                                </button>
                                                                <div className="flex items-baseline gap-1 cursor-text" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement)?.focus()}>
                                                                    <input
                                                                        type="text"
                                                                        placeholder="0"
                                                                        value={limitPrice ? (parseFloat(limitPrice) * 100).toFixed(0) : ''}
                                                                        onFocus={(e) => e.target.select()}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value.replace(/[^0-9]/g, '');
                                                                            setLimitPrice(val ? (parseFloat(val) / 100).toFixed(3) : '');
                                                                        }}
                                                                        className="bg-transparent border-none outline-none text-[24px] font-semibold text-white w-12 text-center p-0 tracking-tight"
                                                                    />
                                                                    <span className="text-[20px] font-bold text-white opacity-40">¢</span>
                                                                </div>
                                                                <button
                                                                    onClick={() => setLimitPrice(prev => Math.min(0.999, parseFloat(prev || '0') + 0.001).toFixed(3))}
                                                                    className="w-10 h-10 flex items-center justify-center text-[#71717A] hover:text-white transition-colors"
                                                                >
                                                                    <Plus size={18} />
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {/* Set Expiration Toggle for SELL */}
                                                        <div className="space-y-3 pt-1">
                                                            <div className="py-4 border-y border-[#262d3f] flex items-center justify-between mt-2 mb-2 px-1">
                                                                <span className="text-[14px] font-medium text-[#71717A]">Set Expiration</span>
                                                                <button
                                                                    onClick={() => setIsExpirationEnabled(!isExpirationEnabled)}
                                                                    className={cn(
                                                                        "w-10 h-5 rounded-full transition-colors relative",
                                                                        isExpirationEnabled ? "bg-[#3B82F6]" : "bg-[#27272A]"
                                                                    )}
                                                                >
                                                                    <div
                                                                        className={cn(
                                                                            "absolute top-1 w-3 h-3 bg-white rounded-full transition-all duration-200 shadow-sm",
                                                                            isExpirationEnabled ? "left-6" : "left-1"
                                                                        )}
                                                                    />
                                                                </button>
                                                            </div>

                                                            <AnimatePresence>
                                                                {isExpirationEnabled && (
                                                                    <motion.div
                                                                        initial={{ height: 0, opacity: 0 }}
                                                                        animate={{ height: 'auto', opacity: 1 }}
                                                                        exit={{ height: 0, opacity: 0 }}
                                                                        className="overflow-visible"
                                                                    >
                                                                        <div className="relative pb-1">
                                                                            <button
                                                                                onClick={() => setIsExpirationDropdownOpen(!isExpirationDropdownOpen)}
                                                                                className="w-full bg-[#0e1116] border border-[#262d3f] rounded-xl px-4 py-3.5 flex items-center justify-between text-[#F4F4F5] hover:border-[#3B82F6]/40 transition-all focus:outline-none"
                                                                            >
                                                                                <span className={cn("text-[14px] font-bold", isExpirationDropdownOpen ? "text-[#3B82F6]" : "text-[#71717A]")}>
                                                                                    {expirationOption}
                                                                                </span>
                                                                                <ChevronDown
                                                                                    size={18}
                                                                                    className={cn("text-[#71717A] transition-transform duration-200", isExpirationDropdownOpen && "rotate-180")}
                                                                                />
                                                                            </button>

                                                                            <AnimatePresence>
                                                                                {isExpirationDropdownOpen && (
                                                                                    <motion.div
                                                                                        initial={{ opacity: 0, y: -10, scale: 0.98 }}
                                                                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                                                                        exit={{ opacity: 0, y: -5, scale: 0.98 }}
                                                                                        className="absolute bottom-full mb-2 left-0 right-0 bg-[#0e1116] border border-[#262d3f] rounded-[16px] shadow-2xl py-2 z-[60] overflow-hidden"
                                                                                    >
                                                                                        {['5m', '1h', '12h', '24h', 'End of day', 'Custom'].map((opt) => (
                                                                                            <button
                                                                                                key={opt}
                                                                                                onClick={() => {
                                                                                                    setExpirationOption(opt);
                                                                                                    setIsExpirationDropdownOpen(false);
                                                                                                }}
                                                                                                className={cn(
                                                                                                    "w-full text-left px-5 py-3 text-[14px] font-bold transition-colors",
                                                                                                    expirationOption === opt
                                                                                                        ? "text-white bg-[#3B82F6]/10"
                                                                                                        : "text-[#71717A] hover:text-[#F4F4F5] hover:bg-[#1A1E26]"
                                                                                                )}
                                                                                            >
                                                                                                {opt}
                                                                                            </button>
                                                                                        ))}
                                                                                    </motion.div>
                                                                                )}
                                                                            </AnimatePresence>
                                                                        </div>
                                                                    </motion.div>
                                                                )}
                                                            </AnimatePresence>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Summary calculations */}
                                        <div className="pt-2">
                                            {tradeType === 'BUY' && orderType === 'Market' && (
                                                <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl p-4 space-y-3.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[13px] font-medium text-[#71717A]">Shares est.</span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            ~{displayPrice > 0 ? (parseFloat(marketAmount || '0') / displayPrice).toLocaleString(undefined, { maximumFractionDigits: 1 }) : '0'} {outcomeLabels[side]}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[13px] font-medium text-[#71717A]">Avg price</span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            {displayCent}¢
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[13px] font-medium text-[#71717A]">Win payout</span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            ${displayPrice > 0 ? (parseFloat(marketAmount || '0') / displayPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                                                        </span>
                                                    </div>
                                                    <div className="pt-3.5 border-t border-[#262d3f] flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[13px] font-medium text-[#71717A]">Potential profit</span>
                                                            <Info size={14} className="text-[#3F3F46]" />
                                                        </div>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[14px] font-bold text-[#22C55E]">
                                                                {(() => {
                                                                    const amt = parseFloat(marketAmount || '0');
                                                                    const estShares = displayPrice > 0 ? amt / displayPrice : 0;
                                                                    const profit = estShares - amt;
                                                                    const pct = amt > 0 ? (profit / amt) * 100 : 0;
                                                                    return `+$${profit.toFixed(2)} (+${pct.toFixed(1)}%)`;
                                                                })()}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {tradeType === 'BUY' && orderType === 'Limit' && (
                                                <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl p-4 space-y-2">
                                                    <div className="flex items-center justify-between font-bold">
                                                        <span className="text-[13px] text-[#71717A]">Total</span>
                                                        <span className="text-[14px] text-[#F4F4F5]">
                                                            ${(parseFloat(shares || '0') * parseFloat(limitPrice || '0')).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div className="flex pt-1.5 border-t border-[#262d3f] items-center justify-between font-bold">
                                                        <span className="text-[13px] text-[#71717A]">To win</span>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[14px] text-[#22C55E]">
                                                                ${(parseFloat(shares || '0') * (1 - parseFloat(limitPrice || '0'))).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            {tradeType === 'SELL' && sellStep === 'input' && (
                                                <div className="bg-[#0e1116] border border-[#262d3f] rounded-xl p-4 space-y-3.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[13px] font-medium text-[#71717A]">Shares to sell</span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            {shares || '0'} {outcomeLabels[side]}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[13px] font-medium text-[#71717A]">
                                                            {orderType === 'Market' ? 'Current price' : 'Limit sell price'}
                                                        </span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            {formatCent(orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'), isRecurring)}¢
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between pt-1">
                                                        <span className="text-[13px] font-medium text-[#71717A]">Proceeds</span>
                                                        <span className="text-[14px] font-bold text-[#F4F4F5]">
                                                            ${(parseFloat(shares || '0') * (orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'))).toFixed(2)}
                                                        </span>
                                                    </div>
                                                    <div className="pt-3.5 border-t border-[#2D2D2D]/30 flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[13px] font-medium text-[#71717A]">Realized P&L</span>
                                                            <Info size={14} className="text-[#3F3F46]" />
                                                        </div>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className={cn(
                                                                "text-[14px] font-bold",
                                                                (() => {
                                                                    const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                                    const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                                    return sellP >= avgP ? "text-[#22c55e]" : "text-[#ef4444]";
                                                                })()
                                                            )}>
                                                                {(() => {
                                                                    const s = parseFloat(shares || '0');
                                                                    const sellP = orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0');
                                                                    const avgP = activePosition ? parseFloat(activePosition.avgPrice) : displayPrice;
                                                                    const pnl = (sellP - avgP) * s;
                                                                    const pnlPct = avgP > 0 ? ((sellP - avgP) / avgP) * 100 : 0;
                                                                    return `${pnl >= 0 ? '+' : ''}${formatCurrency(pnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`;
                                                                })()}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Figma Action Button & Terms (Input Step) */}
                                    {(tradeType === 'BUY' || (tradeType === 'SELL' && sellStep === 'input')) && (
                                        <div className="flex flex-col gap-2 pt-1">
                                            <Button
                                                onClick={handleTradeClick}
                                                disabled={
                                                    isSubmitting ||
                                                    (tradeType === 'SELL' && (
                                                        !activePosition ||
                                                        parseFloat(shares || '0') <= 0 ||
                                                        parseFloat(shares || '0') > parseFloat(activePosition.size)
                                                    ))
                                                }
                                                className={cn(
                                                    "w-full h-[54px] text-[15px] font-bold rounded-xl transition-all hover:-translate-y-0.5 active:translate-y-0 shadow-lg disabled:opacity-60 disabled:pointer-events-none",
                                                    tradeType === 'BUY'
                                                        ? "bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] shadow-[#22C55E]/20"
                                                        : "bg-[#EF4444] hover:bg-[#DC2626] text-white shadow-[#EF4444]/20"
                                                )}
                                            >
                                                {
                                                    isSubmitting ? 'Signing...' : (tradeType === 'BUY' && ((trading.balance || 0) < buyPayableNow.totalUsd || (trading.balance || 0) <= 0)) ? 'Deposit' : tradeType === 'BUY' ? (
                                                        orderType === 'Market'
                                                            ? `Buy ${outcomeLabels[side]} · $${buyPayableNow.totalUsd.toFixed(2)} incl fees`
                                                            : `Place Limit ${outcomeLabels[side]} · $${buyPayableNow.totalUsd.toFixed(2)} incl fees`
                                                    ) : (
                                                        !activePosition ? `No ${outcomeLabels[side]} shares to sell` :
                                                            parseFloat(shares || '0') > parseFloat(activePosition.size) ? 'Insufficient shares' :
                                                                `${orderType === 'Market' ? 'Sell' : 'Limit Sell'} ${parseFloat(shares || '0').toLocaleString()} ${outcomeLabels[side]} · $${(parseFloat(shares || '0') * (orderType === 'Market' ? displayPrice : parseFloat(limitPrice || '0'))).toFixed(2)}`
                                                    )
                                                }
                                            </Button >

                                            <div className="text-center text-[11px] font-medium text-[#4F5B67] px-2 flex items-center justify-center gap-1">
                                                By trading you agree to SURGE's <a href="#" className="text-[#94A3B8] underline hover:text-white transition-colors">Terms of Use</a>
                                            </div>
                                        </div >
                                    )
                                    }
                                </div>

                                {/* Figma Stats Footer */}
                                < div className="border-t border-[#2D2D2D]/60 bg-[#0e1116] grid grid-cols-3 divide-x divide-[#2D2D2D]/60" >
                                    <div className="py-3 px-3 flex flex-col items-center justify-center gap-1">
                                        <span className="text-[14px] font-medium text-[#F4F4F5]">
                                            {market.volume >= 1000000
                                                ? `$${(market.volume / 1000000).toFixed(1)}M`
                                                : `$${(market.volume / 1000).toFixed(0)}K`}
                                        </span>
                                        <span className="text-[10px] font-semibold uppercase tracking-widest text-[#71717A]">Volume</span>
                                    </div>
                                    <div className="py-3 px-3 flex flex-col items-center justify-center gap-1">
                                        <span className="text-[14px] font-medium text-[#F4F4F5]">
                                            {(market.liquidity || 0) >= 1000000
                                                ? `$${((market.liquidity || 0) / 1000000).toFixed(1)}M`
                                                : `$${((market.liquidity || 0) / 1000).toFixed(0)}K`}
                                        </span>
                                        <span className="text-[10px] font-semibold uppercase tracking-widest text-[#71717A]">Liquidity</span>
                                    </div>
                                    <div className="py-3 px-3 flex flex-col items-center justify-center gap-1">
                                        <span className="text-[14px] font-medium text-[#F4F4F5]">
                                            {(market.traderCount || market.commentCount || 0).toLocaleString()}
                                        </span>
                                        <span className="text-[10px] font-semibold uppercase tracking-widest text-[#71717A]">Traders</span>
                                    </div>
                                </div >
                            </Card >
                        )}

                        {/* Duration tabs — only for recurring markets */}
                        {
                            isRecurring && (
                                <div className="flex bg-[#161a24] border border-white/[0.05] rounded-2xl p-1 shadow-2xl">
                                    {[
                                        { label: '5 Min', value: 5 },
                                        { label: '15 Min', value: 15 },
                                        { label: '1 Hour', value: 60 },
                                        { label: '4 Hours', value: 240 },
                                        { label: '1 Day', value: 1440 },
                                    ].filter(d => recurringDurationBuckets.has(d.value)).map((dur) => (
                                        <button
                                            key={dur.value}
                                            onClick={() => handleRecurringDurationSelect(dur.value)}
                                            className={cn(
                                                'flex-1 py-2.5 rounded-xl text-[13px] font-bold transition-all border',
                                                selectedRecurringDuration === dur.value
                                                    ? 'bg-white/[0.07] border-white/10 text-white shadow-sm'
                                                    : 'border-transparent text-[#616880] hover:text-white',
                                            )}
                                        >
                                            {dur.label}
                                        </button>
                                    ))}
                                </div>
                            )
                        }

                        {/* Related recurring markets — other assets at same duration */}
                        {
                            isRecurring && relatedRecurringMarkets.length > 0 && (
                                <Card className="border-[#2D2D2D]/40 shadow-2xl bg-[#161a24] text-white overflow-hidden rounded-[16px]">
                                    <div className="px-5 py-3 bg-[#0e1116] border-b border-white/[0.03]">
                                        <h3 className="text-[10px] font-black uppercase tracking-[0.15em] text-[#71717A]">
                                            Related Markets
                                        </h3>
                                    </div>
                                    <div className="divide-y divide-white/[0.03]">
                                        {relatedRecurringMarkets.map((rm) => (
                                            <Link
                                                key={rm.id}
                                                to={`/market/${rm.slug}`}
                                                className="px-5 py-3.5 flex items-center justify-between hover:bg-white/[0.02] transition-all group"
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    {rm.image && (
                                                        <img src={rm.image} alt={rm.asset} className="w-7 h-7 rounded-lg object-cover border border-white/10 flex-shrink-0" />
                                                    )}
                                                    <span className="text-[13px] font-bold text-[#e1e4e8] group-hover:text-white truncate leading-tight">
                                                        {rm.asset}
                                                    </span>
                                                </div>
                                                <div className={cn(
                                                    "shrink-0 min-w-[50px] text-center px-2 py-1 rounded-lg text-[12px] font-black border",
                                                    rm.upPercent > 55
                                                        ? "bg-[#22c55e]/10 text-[#22c55e] border-[#22c55e]/20"
                                                        : rm.upPercent < 45
                                                            ? "bg-[#ef4444]/10 text-[#ef4444] border-[#ef4444]/20"
                                                            : "bg-[#f0a500]/10 text-[#f0a500] border-[#f0a500]/20",
                                                )}>
                                                    {rm.upPercent}% Up
                                                </div>
                                            </Link>
                                        ))}
                                    </div>
                                </Card>
                            )
                        }

                        {/* Related Markets Section */}
                        <RelatedMarkets marketId={market.id} eventId={market.eventId} />
                    </div >
                </div >

                <TermsModal
                    isOpen={isTermsModalOpen}
                    onClose={() => setIsTermsModalOpen(false)}
                    onAccept={() => {
                        setIsTermsModalOpen(false);
                        if (isOnboardingRequired(trading, address)) {
                            setIsDepositModalOpen(true);
                        }
                    }}
                />

                <DepositModal
                    isOpen={isDepositModalOpen}
                    onClose={() => setIsDepositModalOpen(false)}
                />
            </main >
        </div >
    );
}
