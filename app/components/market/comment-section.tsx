import { useState } from 'react';
import { useCommentsQuery } from '~/hooks/queries/comments';
import { useMarketHoldersQuery } from '~/hooks/queries/markets';
import { cn } from '~/utils/utils';
import { Activity } from 'lucide-react';
import { MarketComments } from './market-comments';
import { MarketHolders } from './market-holders';

interface CommentSectionProps {
    marketId: string;
    eventId: string;
    commentCount?: number;
    liquidity?: number;
    clobTokenIds?: string[];
    conditionId?: string;
    activeClobTokenId?: string;
    activeNoTokenId?: string;
}

type Tab = 'comments' | 'holders' | 'positions' | 'activity';

export function CommentSection({ marketId, eventId, commentCount, liquidity, clobTokenIds, conditionId, activeClobTokenId, activeNoTokenId }: CommentSectionProps) {
    const [activeTab, setActiveTab] = useState<Tab>('comments');

    const { data: comments, isLoading: isCommentsLoading } = useCommentsQuery({
        variables: { parent_entity_id: eventId, fallback_id: marketId, parent_entity_type: 'Event', limit: 50 },
        enabled: activeTab === 'comments' && !!eventId,
    });

    const { data: holdersData, isLoading: isHoldersLoading } = useMarketHoldersQuery({
        variables: { id: marketId, yesToken: clobTokenIds?.[0], noToken: clobTokenIds?.[1], conditionId, activeClobTokenId, activeNoTokenId },
        enabled: activeTab === 'holders' && !!marketId,
    });

    const displayCommentCount = Math.max(comments?.length || 0, commentCount || 0);
    const totalHolders = holdersData ? (holdersData.yes?.length ?? 0) + (holdersData.no?.length ?? 0) : null;

    const tabs = [
        { id: 'comments', label: 'Comments', count: displayCommentCount },
        { id: 'holders',  label: 'Holders',  count: activeTab === 'holders' ? (totalHolders ?? '') : '' },
        { id: 'positions', label: 'Positions', count: liquidity ? Math.floor(liquidity / 50).toString() : '142' },
        { id: 'activity', label: 'Activity' },
    ];

    return (
        <div className="rounded-2xl border border-white/5 bg-[#161a24] overflow-hidden shadow-2xl mt-8">
            {/* Tab Header */}
            <div className="flex items-center px-6 border-b border-white/5 h-14 bg-[#161a24]">
                <div className="flex items-center gap-8 h-full">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as Tab)}
                            className={cn(
                                "flex items-center gap-2 h-full px-1 text-[13px] font-bold transition-all relative",
                                activeTab === tab.id ? "text-white" : "text-[#6e747e] hover:text-[#e1e4e8]"
                            )}
                        >
                            <span>{tab.label}</span>
                            {tab.count !== undefined && tab.count !== null && tab.count !== '' && (
                                <span className={cn(
                                    "px-1.5 py-0.5 rounded-full text-[10px] leading-tight",
                                    activeTab === tab.id ? "bg-surge-purple/20 text-surge-purple" : "bg-white/5 text-[#6e747e]"
                                )}>
                                    {tab.count}
                                </span>
                            )}
                            {activeTab === tab.id && (
                                <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-surge-purple rounded-t-full shadow-[0_-4px_10px_rgba(168,85,247,0.4)]" />
                            )}
                        </button>
                    ))}
                </div>
            </div>

            {/* Tab Content */}
            <div className="p-6">
                {activeTab === 'comments' && (
                    <MarketComments comments={comments} isLoading={isCommentsLoading} />
                )}
                {activeTab === 'holders' && (
                    <MarketHolders holdersData={holdersData} isLoading={isHoldersLoading} />
                )}
                {(activeTab === 'positions' || activeTab === 'activity') && (
                    <div className="py-20 text-center text-[#6e747e]">
                        <Activity className="w-12 h-12 mx-auto mb-4 opacity-10" />
                        <p className="font-bold">{activeTab === 'positions' ? 'Positions' : 'Activity'} data coming soon.</p>
                    </div>
                )}
            </div>
        </div>
    );
}
