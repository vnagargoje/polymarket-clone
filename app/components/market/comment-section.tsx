import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getComments } from '~/services/api/markets';
import { Comment } from '~/types';
import { Button } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { cn } from '~/utils/utils';
import { MessageSquare, Activity, ThumbsUp, Reply, MoreHorizontal } from 'lucide-react';

const formatTimeAgo = (date: Date) => {
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    let interval = seconds / 31536000;
    if (interval > 1) return Math.floor(interval) + "y ago";
    interval = seconds / 2592000;
    if (interval > 1) return Math.floor(interval) + "mo ago";
    interval = seconds / 86400;
    if (interval > 1) return Math.floor(interval) + "d ago";
    interval = seconds / 3600;
    if (interval > 1) return Math.floor(interval) + "h ago";
    interval = seconds / 60;
    if (interval > 1) return Math.floor(interval) + "m ago";
    return Math.floor(seconds) + "s ago";
};

interface CommentSectionProps {
    marketId: string;
    eventId: string;
    commentCount?: number;
    liquidity?: number;
}

type Tab = 'comments' | 'holders' | 'positions' | 'activity';

export function CommentSection({ marketId, eventId, commentCount, liquidity }: CommentSectionProps) {
    const [activeTab, setActiveTab] = useState<Tab>('comments');

    // Fetch comments - with fallback from Event to market type
    const { data: comments, isLoading } = useQuery<Comment[]>({
        queryKey: ['comments', activeTab === 'comments' ? eventId : null, activeTab === 'comments' ? marketId : null],
        queryFn: async () => {
            if (!eventId) return [];

            // Helper to get array from result
            const getArray = (res: any): Comment[] => {
                if (Array.isArray(res)) return res;
                if (res && Array.isArray(res.comments)) return res.comments;
                if (res && Array.isArray(res.data)) return res.data;
                return [];
            };

            // First try Event
            try {
                const res = await getComments({
                    parent_entity_id: eventId,
                    parent_entity_type: 'Event',
                    limit: 50
                });

                let result = getArray(res);

                // If we get comments, return them
                if (result.length > 0) return result;

                // If no comments and we have a separate marketId, try market type
                if (marketId && marketId !== eventId) {
                    const res2 = await getComments({
                        parent_entity_id: marketId,
                        parent_entity_type: 'market',
                        limit: 50
                    });
                    return getArray(res2);
                }
                return result;
            } catch (err) {
                console.error("Failed to fetch comments:", err);
                return [];
            }
        },
        enabled: activeTab === 'comments' && !!eventId,
    });

    const displayCommentCount = Math.max(comments?.length || 0, commentCount || 0);
    // Rough estimate for holders/positions if not available: liquidity / 100
    const displayHolders = liquidity ? (liquidity > 1000 ? `${(liquidity / 1000).toFixed(1)}k` : Math.floor(liquidity / 10).toString()) : '2.8k';
    const displayPositions = liquidity ? Math.floor(liquidity / 50).toString() : '142';

    const tabs = [
        { id: 'comments', label: 'Comments', count: displayCommentCount },
        { id: 'holders', label: 'Holders', count: displayHolders },
        { id: 'positions', label: 'Positions', count: displayPositions },
        { id: 'activity', label: 'Activity' },
    ];

    const [isExpanded, setIsExpanded] = useState(false);
    const visibleComments = isExpanded ? comments : comments?.slice(0, 4);

    return (
        <div className="rounded-2xl border border-white/5 bg-[#161a24] overflow-hidden shadow-2xl mt-8">
            {/* Tabs Header */}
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
                            {tab.count !== undefined && tab.count !== null && (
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

            <div className="p-6">
                {activeTab === 'comments' && (
                    <div className="space-y-8 tracking-tight">
                        {/* Comment Input */}
                        <div className="flex gap-4">
                            <div className="w-10 h-10 rounded-full bg-surge-purple flex items-center justify-center text-white font-bold shrink-0 shadow-lg">
                                A
                            </div>
                            <div className="flex-1 relative group/input">
                                <div className="bg-[#0e1116] border border-white/5 rounded-[12px] p-1 transition-all duration-200 focus-within:border-surge-purple/40">
                                    <textarea
                                        placeholder="Share your take..."
                                        className="w-full bg-transparent border-none px-4 py-3 min-h-[60px] text-[15px] focus:outline-none transition-colors resize-none placeholder:text-[#4F5B67]"
                                    />
                                    <div className="flex justify-end p-1">
                                        <Button size="sm" className="bg-surge-purple hover:bg-surge-purple/90 h-[34px] px-5 font-bold rounded-[10px] text-[13px] transition-all duration-200">
                                            Post
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Comments List */}
                        <div className="space-y-6 mt-10">
                            {isLoading ? (
                                Array.from({ length: 3 }).map((_, i) => (
                                    <div key={i} className="flex gap-4 animate-pulse">
                                        <Skeleton className="w-10 h-10 rounded-full shrink-0" />
                                        <div className="flex-1 space-y-3">
                                            <div className="flex items-center gap-3">
                                                <Skeleton className="h-4 w-32" />
                                                <Skeleton className="h-3 w-16" />
                                            </div>
                                            <Skeleton className="h-16 w-full rounded-lg" />
                                        </div>
                                    </div>
                                ))
                            ) : visibleComments && visibleComments.length > 0 ? (
                                <>
                                    <div className="divide-y divide-white/5">
                                        {visibleComments.map((comment) => (
                                            <div key={comment.id} className="py-6 first:pt-0">
                                                <CommentItem comment={comment} />
                                            </div>
                                        ))}
                                    </div>

                                    {comments && comments.length > 4 && (
                                        <div className="flex justify-center pt-2">
                                            <button
                                                onClick={() => setIsExpanded(!isExpanded)}
                                                className="flex items-center gap-2 text-[#6e747e] hover:text-white font-bold text-[14px] transition-colors py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10"
                                            >
                                                {isExpanded ? 'Show less' : 'Show more'}
                                                <MoreHorizontal className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-90")} />
                                            </button>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="text-center py-12 text-[#6e747e]">
                                    <MessageSquare className="w-12 h-12 mx-auto mb-4 opacity-10" />
                                    <p className="font-bold">No comments yet. Be the first to share your take!</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab !== 'comments' && (
                    <div className="py-20 text-center text-[#6e747e]">
                        <Activity className="w-12 h-12 mx-auto mb-4 opacity-10" />
                        <p className="font-bold">Holders and Activity data coming soon.</p>
                    </div>
                )}
            </div>
        </div>
    );
}

function CommentItem({ comment }: { comment: Comment }) {
    const timeAgo = formatTimeAgo(new Date(comment.createdAt));

    return (
        <div className="group">
            <div className="flex gap-4">
                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-white/5 overflow-hidden shrink-0 border border-white/5 shadow-sm">
                    {comment.profile?.profileImage ? (
                        <img src={comment.profile.profileImage} alt={comment.profile.pseudonym || 'User'} className="w-full h-full object-cover" />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-[13px] font-black text-[#6e747e] bg-gradient-to-br from-white/5 to-white/[0.02]">
                            {(comment.profile?.pseudonym || '?').substring(0, 1).toUpperCase()}
                        </div>
                    )}
                </div>

                <div className="flex-1 space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2.5 mb-1">
                        <div className="flex items-center gap-2.5">
                            <span className="font-bold text-[14px] text-white hover:underline cursor-pointer transition-colors">
                                {comment.profile?.pseudonym || 'Anonymous'}
                            </span>
                            {comment.profile?.isMod && (
                                <span className="bg-surge-purple/10 text-surge-purple text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-widest border border-surge-purple/20">
                                    MOD
                                </span>
                            )}
                            {/* Mock badges based on the mockup - in real usage these would come from the API */}
                            {comment.profile.pseudonym === 'BestRegard' && (
                                <span className="bg-[#fb434c]/10 text-[#fb434c] text-[10px] font-bold px-1.5 py-0.5 rounded border border-[#fb434c]/20">
                                    100 NO
                                </span>
                            )}
                            {comment.profile.pseudonym === 'DegenEricoro' && (
                                <span className="bg-[#00c076]/10 text-[#00c076] text-[10px] font-bold px-1.5 py-0.5 rounded border border-[#00c076]/20">
                                    YES HOLDER
                                </span>
                            )}
                        </div>
                        <span className="text-[12px] text-[#6e747e] font-medium shrink-0">{timeAgo}</span>
                    </div>

                    <div className="text-[15px] text-[#c4c7cc] leading-relaxed break-words">
                        {comment.body}
                    </div>

                    <div className="flex items-center gap-5 pt-1">
                        <button className="flex items-center gap-1.5 text-[12px] font-bold text-[#6e747e] hover:text-[#e1e4e8] transition-colors">
                            <ThumbsUp className="w-3.5 h-3.5" />
                            {comment.reactionCount > 0 && <span>{comment.reactionCount}</span>}
                        </button>
                        <button className="text-[12px] font-bold text-[#6e747e] hover:text-[#e1e4e8] transition-colors flex items-center gap-1.5">
                            <Reply className="w-3.5 h-3.5" />
                            Reply
                        </button>
                        <button className="opacity-0 group-hover:opacity-100 transition-opacity text-[#6e747e] hover:text-[#e1e4e8]">
                            <MoreHorizontal className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
