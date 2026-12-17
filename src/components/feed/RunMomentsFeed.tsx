import React, { useEffect, useMemo, useState } from 'react';
import { Users, Plus, Loader2, Camera, ImagePlus } from 'lucide-react';
import { subscribeToFeedPosts } from '@/src/services/postService';
import {
  cancelFollowRequest,
  followAthlete,
  subscribeToFollowing,
  subscribeToOutgoingFollowRequests,
  unfollowAthlete,
} from '@/src/services/followService';
import {
  filterPostsForFollowingFeed,
  resolveFollowRelationState,
} from '@/src/utils/followLogic';
import type { SocialPost } from '@/src/types/post';
import { PostCard } from '@/src/components/feed/PostCard';
import { CommentsSheet } from '@/src/components/feed/CommentsSheet';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { cn } from '@/src/lib/utils';

interface RunMomentsFeedProps {
  currentUser: {
    uid: string;
    name: string;
    photoUrl: string;
  };
  onCreatePost: () => void;
  onNotify?: (message: string) => void;
}

type FeedFilter = 'all' | 'following';

export function RunMomentsFeed({ currentUser, onCreatePost, onNotify }: RunMomentsFeedProps) {
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [outgoingRequestedIds, setOutgoingRequestedIds] = useState<Set<string>>(new Set());
  const [followBusyUids, setFollowBusyUids] = useState<Set<string>>(new Set());

  useEffect(() => {
    setPosts([]);
    setActiveCommentPostId(null);

    if (!currentUser.uid) {
      setLoading(false);
      setFollowingIds(new Set());
      setOutgoingRequestedIds(new Set());
      return;
    }

    setLoading(true);
    const unsubPosts = subscribeToFeedPosts(
      currentUser.uid,
      (list) => {
        setPosts(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const unsubFollowing = subscribeToFollowing(currentUser.uid, (edges) => {
      setFollowingIds(new Set(edges.map((e) => e.userId)));
    });

    const unsubRequests = subscribeToOutgoingFollowRequests(currentUser.uid, (pendingIds) => {
      setOutgoingRequestedIds(pendingIds);
    });

    return () => {
      unsubPosts();
      unsubFollowing();
      unsubRequests();
    };
  }, [currentUser.uid]);

  const handleToggleFollow = async (post: SocialPost) => {
    if (!currentUser.uid || !post.authorId || post.authorId === currentUser.uid) return;
    if (followBusyUids.has(post.authorId)) return;

    const currentState = resolveFollowRelationState({
      viewerUid: currentUser.uid,
      targetUid: post.authorId,
      followingIds,
      outgoingRequestedIds,
    });

    setFollowBusyUids((prev) => new Set(prev).add(post.authorId));
    try {
      if (currentState === 'following') {
        await unfollowAthlete(post.authorId);
        onNotify?.(`Unfollowed ${post.authorName}.`);
      } else if (currentState === 'requested') {
        await cancelFollowRequest(post.authorId);
        onNotify?.(`Follow request to ${post.authorName} cancelled.`);
      } else {
        const result = await followAthlete(
          {
            uid: post.authorId,
            name: post.authorName,
            photoUrl: post.authorPhotoUrl,
          },
          currentUser
        );
        if (result === 'requested') {
          onNotify?.(`Follow request sent to ${post.authorName}.`);
        } else {
          onNotify?.(`Now following ${post.authorName}.`);
        }
      }
    } catch (err: any) {
      onNotify?.(err?.message || 'Could not update follow status.');
    } finally {
      setFollowBusyUids((prev) => {
        const next = new Set(prev);
        next.delete(post.authorId);
        return next;
      });
    }
  };

  const followingPosts = useMemo(
    () => filterPostsForFollowingFeed(posts, currentUser.uid, followingIds),
    [posts, currentUser.uid, followingIds]
  );

  const filteredPosts = useMemo(() => {
    if (filter === 'following') return followingPosts;
    return posts;
  }, [posts, followingPosts, filter]);

  const activeCommentPost = useMemo(
    () => posts.find((p) => p.id === activeCommentPostId) || null,
    [posts, activeCommentPostId]
  );

  useEffect(() => {
    if (activeCommentPostId && !loading && !posts.some((p) => p.id === activeCommentPostId)) {
      setActiveCommentPostId(null);
      onNotify?.('This post is no longer available.');
    }
  }, [activeCommentPostId, posts, loading, onNotify]);

  return (
    <section className="space-y-3.5 pt-0.5">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Camera size={16} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
          <h2 className="font-display text-[16px] font-semibold text-white tracking-tight truncate">
            Run Moments
          </h2>
        </div>

        <button
          type="button"
          onClick={onCreatePost}
          className="h-8 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus size={13} strokeWidth={2} />
          <span>New Post</span>
        </button>
      </div>

      {/* Quick Post Composer Bar */}
      <button
        type="button"
        onClick={onCreatePost}
        className="w-full rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] p-3 flex items-center gap-3 text-left transition-colors cursor-pointer group"
      >
        <RtAvatar src={currentUser.photoUrl} alt={currentUser.name} size={34} />
        <span className="flex-1 text-[13px] text-[#71717A] group-hover:text-[#A1A1AA] truncate transition-colors">
          Share a run map, pace, or photo...
        </span>
        <span className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center shrink-0">
          <ImagePlus size={15} strokeWidth={1.6} />
        </span>
      </button>

      {/* Monochrome Segmented Feed Filter: All | Following */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-[#141414] border border-[#262626] gap-1">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cn(
            'h-8 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap',
            filter === 'all'
              ? 'bg-white text-[#0A0A0A] font-semibold'
              : 'text-[#A1A1AA] hover:text-white'
          )}
        >
          <span>All</span>
          <span className="font-dotted tabular-nums opacity-80">{posts.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('following')}
          className={cn(
            'h-8 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap',
            filter === 'following'
              ? 'bg-white text-[#0A0A0A] font-semibold'
              : 'text-[#A1A1AA] hover:text-white'
          )}
        >
          <Users size={12} strokeWidth={1.75} />
          <span>Following</span>
          <span className="font-dotted tabular-nums opacity-80">{followingPosts.length}</span>
        </button>
      </div>

      {/* Feed Stream */}
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-[12.5px] text-[#A1A1AA]">
          <Loader2 size={15} className="animate-spin text-white" />
          <span>Loading run posts...</span>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] py-7 px-5 text-center flex flex-col items-center">
          <span className="w-10 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#A1A1AA] mb-3">
            <ImagePlus size={18} strokeWidth={1.5} />
          </span>
          <p className="font-display text-[14.5px] font-semibold text-white">
            {filter === 'following'
              ? 'No posts from people you follow yet'
              : 'No run moments posted yet'}
          </p>
          <p className="text-[12px] text-[#A1A1AA] mt-1 max-w-xs leading-relaxed">
            {filter === 'following'
              ? 'Tap Follow next to any runner’s name on a post or in Connections to see their runs here.'
              : 'Post your GPS route map alongside photos from your run as swipeable slides.'}
          </p>
          <button
            type="button"
            onClick={filter === 'following' ? () => setFilter('all') : onCreatePost}
            className="mt-4 h-9 px-4 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {filter === 'following' ? (
              <span>Browse All Posts</span>
            ) : (
              <>
                <Plus size={14} strokeWidth={2} />
                <span>Create Post</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const followState = resolveFollowRelationState({
              viewerUid: currentUser.uid,
              targetUid: post.authorId,
              followingIds,
              outgoingRequestedIds,
            });
            return (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                onOpenComments={(p) => setActiveCommentPostId(p.id)}
                onPostDeleted={(deletedId) => {
                  setPosts((prev) => prev.filter((item) => item.id !== deletedId));
                  if (activeCommentPostId === deletedId) {
                    setActiveCommentPostId(null);
                  }
                }}
                onNotify={onNotify}
                followState={followState}
                followBusy={followBusyUids.has(post.authorId)}
                onToggleFollow={handleToggleFollow}
              />
            );
          })}
        </div>
      )}

      <CommentsSheet
        post={activeCommentPost}
        currentUser={currentUser}
        onClose={() => setActiveCommentPostId(null)}
      />
    </section>
  );
}

