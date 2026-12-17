import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Heart,
  MessageCircle,
  Globe,
  Lock,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
  Loader2,
  Pencil,
  MapPin,
  Map as MapIcon,
  Camera,
  UserPlus,
  UserCheck,
  Clock,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/src/firebase/config';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import type { FollowRelationState } from '@/src/utils/followLogic';
import {
  deleteSocialPost,
  isPostAuthor as checkIsPostAuthor,
  subscribeToPostLikes,
  togglePostLike,
  updatePostDetails,
  updatePostVisibility,
} from '@/src/services/postService';
import type { PostLike, SocialPost } from '@/src/types/post';
import { cn } from '@/src/lib/utils';

interface PostCardProps {
  post: SocialPost;
  currentUser: {
    uid: string;
    name: string;
    photoUrl: string;
  };
  onOpenComments: (post: SocialPost) => void;
  onPostDeleted?: (postId: string) => void;
  onNotify?: (message: string) => void;
  followState?: FollowRelationState;
  followBusy?: boolean;
  onToggleFollow?: (post: SocialPost) => void;
}

function formatPostTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatRunDuration(sec: number): string {
  if (!sec || sec <= 0) return '0:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  }
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function PostCard({
  post,
  currentUser,
  onOpenComments,
  onPostDeleted,
  onNotify,
  followState = 'none',
  followBusy = false,
  onToggleFollow,
}: PostCardProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<number>(0);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likePending, setLikePending] = useState(false);
  const [optimisticDelta, setOptimisticDelta] = useState(0);
  const [showHeartBurst, setShowHeartBurst] = useState(false);

  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption || '');
  const [editLocation, setEditLocation] = useState(post.location || '');
  const [busyAction, setBusyAction] = useState(false);

  const [showLikers, setShowLikers] = useState(false);
  const [likers, setLikers] = useState<PostLike[]>([]);
  const [loadingLikers, setLoadingLikers] = useState(false);

  const isAuthor = checkIsPostAuthor(post, currentUser.uid);
  const displayedLikeCount = Math.max(0, post.likeCount + optimisticDelta);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!isAuthor) {
      setMenuOpen(false);
      setShowDeleteModal(false);
      setShowEditModal(false);
    }
  }, [isAuthor]);

  useEffect(() => {
    if (!currentUser.uid || !post.id) return;
    let active = true;
    getDoc(doc(db, 'posts', post.id, 'likes', currentUser.uid))
      .then((snap) => {
        if (active) setIsLiked(snap.exists());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [post.id, currentUser.uid]);

  useEffect(() => {
    setOptimisticDelta(0);
  }, [post.likeCount]);

  useEffect(() => {
    if (!showLikers) return;
    setLoadingLikers(true);
    const unsub = subscribeToPostLikes(post.id, (list) => {
      setLikers(list);
      setLoadingLikers(false);
    });
    return () => unsub();
  }, [showLikers, post.id]);

  const handleScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeIndex && idx >= 0 && idx < post.slides.length) {
      setActiveIndex(idx);
    }
  };

  const scrollToSlide = (targetIdx: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(post.slides.length - 1, targetIdx));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  const triggerLikeToggle = async (forceLikeOnly = false) => {
    if (likePending) return;
    if (forceLikeOnly && isLiked) {
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 700);
      return;
    }

    const nextLiked = forceLikeOnly ? true : !isLiked;
    setLikePending(true);
    setIsLiked(nextLiked);
    setOptimisticDelta(nextLiked ? 1 : -1);

    if (nextLiked) {
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 700);
    }

    try {
      await togglePostLike(post.id, currentUser, nextLiked);
    } catch {
      setIsLiked(!nextLiked);
      setOptimisticDelta(0);
    } finally {
      setLikePending(false);
    }
  };

  const handleMediaTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      triggerLikeToggle(true);
    }
    lastTapRef.current = now;
  };

  const handleToggleVisibility = async () => {
    if (!isAuthor || busyAction) return;
    setBusyAction(true);
    try {
      const next = post.visibility === 'public' ? 'private' : 'public';
      await updatePostVisibility(post, next);
      setMenuOpen(false);
      onNotify?.(
        next === 'private'
          ? 'Post switched to Followers & Crew.'
          : 'Post is now visible publicly.'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'Could not update audience.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenEdit = () => {
    if (!isAuthor) return;
    setEditCaption(post.caption || '');
    setEditLocation(post.location || '');
    setMenuOpen(false);
    setShowEditModal(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthor || busyAction) return;
    setBusyAction(true);
    try {
      await updatePostDetails(post, {
        caption: editCaption,
        location: editLocation,
      });
      setShowEditModal(false);
      onNotify?.('Post updated.');
    } catch (err: any) {
      onNotify?.(err?.message || 'Could not update post.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async () => {
    if (!isAuthor || busyAction) return;
    setBusyAction(true);
    try {
      await deleteSocialPost(post);
      setMenuOpen(false);
      setShowDeleteModal(false);
      onPostDeleted?.(post.id);
      onNotify?.('Post permanently deleted.');
    } catch (err: any) {
      onNotify?.(err?.message || 'Only the post author can delete this post.');
    } finally {
      setBusyAction(false);
    }
  };

  const slides = post.slides || [];
  const currentSlide = slides[activeIndex] || slides[0];
  const captionTooLong = post.caption.length > 130;

  return (
    <article className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden text-white">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2.5 px-3.5 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <RtAvatar src={post.authorPhotoUrl} alt={post.authorName} size={34} />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[13.5px] font-semibold text-white truncate">
                {post.authorName}
              </span>
              {!isAuthor && onToggleFollow && followState !== 'self' && (
                <button
                  type="button"
                  data-haptic="selection"
                  disabled={followBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFollow(post);
                  }}
                  aria-label={
                    followState === 'following'
                      ? `Unfollow ${post.authorName}`
                      : followState === 'requested'
                        ? `Cancel follow request to ${post.authorName}`
                        : `Follow ${post.authorName}`
                  }
                  className={cn(
                    'h-6 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60',
                    followState === 'following'
                      ? 'bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#D4D4D8] hover:text-white'
                      : followState === 'requested'
                        ? 'bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white'
                        : 'bg-[#2554C6] hover:bg-[#1E46A8] text-white'
                  )}
                >
                  {followState === 'following' ? (
                    <UserCheck size={11} strokeWidth={2} />
                  ) : followState === 'requested' ? (
                    <Clock size={11} strokeWidth={2} />
                  ) : (
                    <UserPlus size={11} strokeWidth={2} />
                  )}
                  <span>
                    {followBusy
                      ? '...'
                      : followState === 'following'
                        ? 'Following'
                        : followState === 'requested'
                          ? 'Requested'
                          : 'Follow'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#71717A] truncate">
              {post.location && (
                <>
                  <span className="truncate max-w-[125px] text-[#A1A1AA]">{post.location}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="tabular-nums shrink-0">{formatPostTime(post.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium shrink-0 text-[#A1A1AA]">
                {post.visibility === 'private' ? (
                  <Lock size={10} strokeWidth={1.75} />
                ) : (
                  <Globe size={10} strokeWidth={1.75} />
                )}
                <span>{post.visibility === 'private' ? 'Followers & Crew' : 'Public'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Author-Only Management Menu */}
        {isAuthor && (
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              data-haptic="light"
              onClick={() => setMenuOpen((o) => !o)}
              className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Manage your post"
            >
              <MoreHorizontal size={16} strokeWidth={1.75} />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-10 z-30 w-52 rounded-xl bg-[#141414] border border-[#2A2A2A] shadow-xl overflow-hidden py-1">
                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={handleOpenEdit}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] font-medium text-white hover:bg-[#1C1C1E] flex items-center gap-2 cursor-pointer"
                >
                  <Pencil size={14} strokeWidth={1.6} className="text-[#A1A1AA]" />
                  <span>Edit Caption</span>
                </button>

                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={handleToggleVisibility}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] font-medium text-white hover:bg-[#1C1C1E] flex items-center gap-2 cursor-pointer"
                >
                  {post.visibility === 'public' ? (
                    <>
                      <Lock size={14} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Followers & Crew</span>
                    </>
                  ) : (
                    <>
                      <Globe size={14} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Make Public</span>
                    </>
                  )}
                </button>

                <div className="my-1 border-t border-[#262626]" />

                <button
                  type="button"
                  data-haptic="warning"
                  disabled={busyAction}
                  onClick={() => {
                    setMenuOpen(false);
                    setShowDeleteModal(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] font-medium text-[#D4D4D8] hover:bg-[#1C1C1E] hover:text-white flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 size={14} strokeWidth={1.6} />
                  <span>Delete Post</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Swipeable Carousel */}
      <div className="relative bg-[#0A0A0A] select-none border-y border-[#262626]">
        <div
          ref={carouselRef}
          onScroll={handleScroll}
          onClick={handleMediaTap}
          className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
        >
          {slides.map((slide, idx) => (
            <div
              key={slide.id || idx}
              className="w-full shrink-0 snap-center aspect-[4/5] max-h-[460px] bg-[#0A0A0A] relative flex items-center justify-center overflow-hidden"
            >
              <img
                src={slide.imageUrl}
                alt={slide.label || `${post.authorName} run post slide ${idx + 1}`}
                referrerPolicy="no-referrer"
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </div>

        {/* Slide Type Marker */}
        {currentSlide && (slides.length > 1 || currentSlide.type === 'map') && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0A0A0A]/90 border border-[#262626] text-[10.5px] font-medium text-white flex items-center gap-1.5 pointer-events-none">
            {currentSlide.type === 'map' ? (
              <MapIcon size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
            ) : (
              <Camera size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
            )}
            <span>{currentSlide.type === 'map' ? 'Run Map' : 'Moment'}</span>
          </div>
        )}

        {/* Slide Counter */}
        {slides.length > 1 && (
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#0A0A0A]/90 border border-[#262626] text-[10.5px] font-medium text-white tabular-nums pointer-events-none">
            {activeIndex + 1} / {slides.length}
          </div>
        )}

        {slides.length > 1 && activeIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              scrollToSlide(activeIndex - 1);
            }}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-[#0A0A0A]/90 hover:bg-[#141414] border border-[#262626] text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Previous slide"
          >
            <ChevronLeft size={16} strokeWidth={1.75} />
          </button>
        )}
        {slides.length > 1 && activeIndex < slides.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              scrollToSlide(activeIndex + 1);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-[#0A0A0A]/90 hover:bg-[#141414] border border-[#262626] text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Next slide"
          >
            <ChevronRight size={16} strokeWidth={1.75} />
          </button>
        )}

        <AnimatePresence>
          {showHeartBurst && (
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1.15, opacity: 1 }}
              exit={{ scale: 1.45, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <Heart
                size={72}
                strokeWidth={1.5}
                className="text-white fill-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)]"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Carousel Dots */}
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-2.5">
          {slides.map((s, idx) => (
            <button
              key={s.id || idx}
              type="button"
              onClick={() => scrollToSlide(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={cn(
                'h-1.5 rounded-full transition-all cursor-pointer',
                idx === activeIndex ? 'w-4 bg-white' : 'w-1.5 bg-[#3F3F46]'
              )}
            />
          ))}
        </div>
      )}

      {/* Action Bar */}
      <div className="px-3.5 pt-2.5 pb-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => triggerLikeToggle(false)}
                disabled={likePending}
                className="w-8 h-8 -ml-1 rounded-lg hover:bg-[#1C1C1E] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                aria-label={isLiked ? 'Unlike post' : 'Like post'}
              >
                <Heart
                  size={19}
                  strokeWidth={1.6}
                  className={cn(
                    'transition-colors',
                    isLiked ? 'text-white fill-white' : 'text-[#A1A1AA] hover:text-white'
                  )}
                />
              </button>
              {displayedLikeCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLikers(true)}
                  className="text-[12.5px] font-semibold text-white hover:underline tabular-nums cursor-pointer"
                >
                  {displayedLikeCount}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenComments(post)}
              className="flex items-center gap-1.5 h-8 px-1.5 rounded-lg hover:bg-[#1C1C1E] active:scale-95 transition-all cursor-pointer"
              aria-label="Open comments"
            >
              <MessageCircle size={18} strokeWidth={1.6} className="text-[#A1A1AA] hover:text-white" />
              {post.commentCount > 0 && (
                <span className="text-[12.5px] font-semibold text-white tabular-nums">
                  {post.commentCount}
                </span>
              )}
            </button>
          </div>

          {post.runSummary && post.runSummary.distance > 0 && (
            <div className="text-[11.5px] font-mono font-medium text-[#A1A1AA] tabular-nums truncate">
              <span className="text-white font-semibold">
                {post.runSummary.distance.toFixed(2)} km
              </span>
              {post.runSummary.duration > 0 && (
                <>
                  <span className="mx-1.5 text-[#3F3F46]">·</span>
                  <span>{formatRunDuration(post.runSummary.duration)}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Caption */}
        {post.caption && (
          <div className="text-[13px] text-[#D4D4D8] leading-relaxed break-words">
            <span className="font-semibold text-white mr-1.5">{post.authorName}</span>
            <span>
              {captionTooLong && !captionExpanded
                ? `${post.caption.slice(0, 130)}...`
                : post.caption}
            </span>
            {captionTooLong && !captionExpanded && (
              <button
                type="button"
                onClick={() => setCaptionExpanded(true)}
                className="ml-1.5 text-[12px] font-medium text-[#71717A] hover:text-white cursor-pointer"
              >
                more
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenComments(post)}
          className="text-[12px] font-medium text-[#71717A] hover:text-[#D4D4D8] transition-colors cursor-pointer block"
        >
          {post.commentCount > 0
            ? `View ${post.commentCount === 1 ? '1 comment' : `all ${post.commentCount} comments`}`
            : 'Add a comment...'}
        </button>
      </div>

      {/* Edit Modal */}
      {isAuthor &&
        showEditModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !busyAction && setShowEditModal(false)}
          >
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-md bg-[#141414] border border-[#262626] text-white rounded-t-2xl sm:rounded-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#262626]">
                <h4 className="text-[15px] font-semibold text-white">Edit Post</h4>
                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={() => setShowEditModal(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center cursor-pointer text-[#A1A1AA] hover:text-white"
                  aria-label="Close edit dialog"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>

              <div className="p-4 space-y-3.5">
                <div>
                  <label className="block text-[11.5px] font-medium text-[#A1A1AA] mb-1.5">
                    Caption
                  </label>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={editCaption}
                    onChange={(e) => setEditCaption(e.target.value)}
                    placeholder="Write a caption..."
                    className="w-full rounded-xl bg-[#0A0A0A] border border-[#262626] focus:border-white/50 px-3.5 py-2.5 text-[13px] text-white placeholder:text-[#71717A] focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <label className="block text-[11.5px] font-medium text-[#A1A1AA] mb-1.5">
                    Location
                  </label>
                  <div className="relative">
                    <MapPin
                      size={14}
                      strokeWidth={1.6}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A]"
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      placeholder="Add location (optional)"
                      className="w-full h-10 rounded-xl bg-[#0A0A0A] border border-[#262626] focus:border-white/50 pl-9 pr-3.5 text-[13px] text-white placeholder:text-[#71717A] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="px-4 pt-3 pb-[max(1rem,var(--safe-bottom))] flex items-center gap-2.5 border-t border-[#262626]">
                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white text-[13px] font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-haptic="success"
                  disabled={busyAction}
                  className="flex-1 h-10 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Delete Confirmation Modal */}
      {isAuthor &&
        showDeleteModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] bg-black/80 flex items-center justify-center p-4"
            onClick={() => !busyAction && setShowDeleteModal(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] text-white p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
                    <Trash2 size={16} strokeWidth={1.6} />
                  </div>
                  <h4 className="text-[16px] font-semibold text-white">Delete Post?</h4>
                </div>
                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={() => setShowDeleteModal(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center cursor-pointer text-[#A1A1AA] hover:text-white"
                  aria-label="Cancel delete"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>

              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                This will permanently remove your post, likes, and comments from everyone&apos;s feed. This action cannot be undone.
              </p>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-haptic="light"
                  disabled={busyAction}
                  onClick={() => setShowDeleteModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white text-[13px] font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-haptic="warning"
                  disabled={busyAction}
                  onClick={handleDelete}
                  className="flex-1 h-10 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {busyAction ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} strokeWidth={1.75} />}
                  <span>{busyAction ? 'Deleting...' : 'Delete'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Likers Modal */}
      {showLikers &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowLikers(false)}
          >
            <div
              className="w-full max-w-sm bg-[#141414] border border-[#262626] text-white rounded-t-2xl sm:rounded-2xl max-h-[65dvh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#262626]">
                <h4 className="text-[14.5px] font-semibold text-white">Likes</h4>
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => setShowLikers(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center cursor-pointer text-[#A1A1AA] hover:text-white"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 pb-[max(1rem,var(--safe-bottom))]">
                {loadingLikers ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-[12px] text-[#A1A1AA]">
                    <Loader2 size={15} className="animate-spin text-white" />
                    <span>Loading...</span>
                  </div>
                ) : likers.length === 0 ? (
                  <p className="py-8 text-center text-[12.5px] text-[#71717A]">No likes yet.</p>
                ) : (
                  likers.map((like) => (
                    <div key={like.userId} className="flex items-center gap-2.5">
                      <RtAvatar src={like.userPhotoUrl} alt={like.userName} size={32} />
                      <span className="text-[13px] font-medium text-white truncate">
                        {like.userName}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </article>
  );
}
