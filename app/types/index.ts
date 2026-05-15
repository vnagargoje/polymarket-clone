export interface Market {
    id: string;
    eventId?: string; // Parent event ID for comments
    slug?: string;
    title: string;
    description: string;
    category: string;
    volume: number;
    volume24h?: number;
    liquidity?: number;
    endDate: string; // ISO date string
    startDate?: string;
    eventStartTime?: string;
    outcomes: Outcome[];
    active: boolean;
    closed?: boolean;
    image?: string;
    clobTokenIds?: string[];
    conditionId?: string;
    resolutionSource?: string;
    rules?: string;
    percentChange?: number;
    commentCount?: number;
    traderCount?: number;
    tags?: Array<string | { label?: string; slug?: string } | undefined>;
    subCategory?: string;
    isRecurring?: boolean;
    acceptingOrders?: boolean;
    seriesSlug?: string;
    updatedAt?: string;
    createdAt?: string;
    eventSlug?: string;
    polymarketSymbol?: string;
    negRisk?: boolean;
}

export interface Outcome {
    id: string;
    name: string;
    price: number; // Probability (0-1)
    volume: number;
    image?: string;
    clobTokenId?: string; // CLOB token ID for live price fetching (YES)
    clobTokenIdNo?: string; // CLOB token ID for live price fetching (NO)
    noPrice?: number; // Real market price for NO side
    percentChange?: number;
    conditionId?: string;
}

export interface MarketFilter {
    category?: string;
    search?: string;
    sortBy?: 'volume' | 'endDate' | 'liquidity';
    sortDirection?: 'asc' | 'desc';
    marketType?: 'recurring-live';
}

export interface Comment {
    id: string;
    body: string;
    parentEntityType: string;
    parentEntityID: number;
    parentCommentID?: string;
    userAddress: string;
    replyAddress?: string;
    createdAt: string;
    updatedAt: string;
    profile: Profile;
    reactionCount: number;
    reportCount: number;
    reactions?: any[];
}

export interface Profile {
    name: string;
    pseudonym: string;
    displayUsernamePublic: boolean;
    bio?: string;
    isMod?: boolean;
    isCreator?: boolean;
    proxyWallet?: string;
    baseAddress?: string;
    profileImage?: string;
}

export interface SidebarFilter {
    label: string;
    slug: string;
    count: number;
    image?: string;
    children?: SidebarFilter[];
}

export interface ApiResponse<T> {
    data: T;
    meta?: {
        total: number;
        page: number;
        limit: number;
        hasMore?: boolean;
    };
    sidebar?: {
        timeFilters: SidebarFilter[];
        topicFilters: SidebarFilter[];
        totalCount: number;
    };
}

export interface Activity {
    id: string;
    timestamp: string;
    userAddress: string;
    userName?: string;
    outcomeId: string;
    side: 'YES' | 'NO';
    size: number;
    price: number;
}

export type TradingOnboardingStatus =
    | 'disconnected'
    | 'checking'
    | 'needs_registration'
    | 'waiting_for_proxy'
    | 'needs_deposit'
    | 'needs_api_key'
    | 'needs_approvals'
    | 'ready'
    | 'trading'
    | 'withdrawing'
    | 'error';

export type TradingNextAction =
    | 'connect_wallet'
    | 'check_status'
    | 'register_wallet'
    | 'wait_proxy'
    | 'deposit_funds'
    | 'enable_api'
    | 'approve_tokens'
    | 'none';

export type TradingAccountClass =
    | 'unknown'
    | 'fresh_wallet'
    | 'returning_app_wallet'
    | 'existing_polymarket_wallet';

// Bridge API Types
export interface BridgeToken {
    name: string;
    symbol: string;
    address: string;
    decimals: number;
}

export interface BridgeAsset {
    chainId: string;
    chainName: string;
    token: BridgeToken;
    minCheckoutUsd: number;
}

export interface DepositAddresses {
    evm?: string;
    svm?: string;
    btc?: string;
    tvm?: string;
    [key: string]: string | undefined;
}

export type BridgeFlowStep = 
    | 'selection'    // User choosing chain/token
    | 'preparing'    // Getting bridge address
    | 'sign'         // Waiting for wallet signature
    | 'bridging'     // Transaction sent, waiting for bridge detection
    | 'converting'   // Bridge detected, converting to pUSD
    | 'completed'    // Funds arrived in Trading Wallet
    | 'deposit'      // Manual address display
    | 'failed';      // Error state

export interface BridgeDepositStatus {
    id: string;
    status: string;
    amount: string;
    token: string;
    txHash?: string;
    createdAt: string;
}

export interface BridgeStatusResponse {
    status: 'pending' | 'completed' | 'failed' | 'not_found';
    deposits: BridgeDepositStatus[];
}
