import React, { useState } from 'react';
import { Comment } from '~/types';
import { Button } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { MessageSquare, ThumbsUp, Reply, MoreHorizontal } from 'lucide-react';
import { cn } from '~/utils/utils';

const formatTimeAgo = (date: Date) => {
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    let interval = seconds / 31536000;
    if (interval > 1) return Math.floor(interval) + 'y ago';
    interval = seconds / 2592000;
    if (interval > 1) return Math.floor(interval) + 'mo ago';
    interval = seconds / 86400;
    if (interval > 1) return Math.floor(interval) + 'd ago';
    interval = seconds / 3600;
    if (interval > 1) return Math.floor(interval) + 'h ago';
    interval = seconds / 60;
    if (interval > 1) return Math.floor(interval) + 'm ago';
    return Math.floor(seconds) + 's ago';
};

function CommentItem({ comment }: { comment: Comment }) {
    const timeAgo = formatTimeAgo(new Date(comment.createdAt));

    return (
        <div className="group">
            <div className="flex gap-4">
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

interface MarketCommentsProps {
    comments?: Comment[];
    isLoading: boolean;
}

export function MarketComments({ comments, isLoading }: MarketCommentsProps) {
    const [isExpanded, setIsExpanded] = useState(false);
    const visibleComments = isExpanded ? comments : comments?.slice(0, 4);

    return (
        <div className="space-y-8 tracking-tight">
            {/* Input */}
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

            {/* List */}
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
    );
}
