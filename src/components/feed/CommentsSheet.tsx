import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Send, Lock, Globe, Trash2, Loader2 } from 'lucide-react';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import {
  addPostComment,
  deletePostComment,
  isPostAuthor as checkIsPostAuthor,
  subscribeToPostComments,
} from '@/src/services/postService';
import { auth } from '@/src/firebase/config';
import type { PostComment, SocialPost } from '@/src/types/post';
import { cn } from '@/src/lib/utils';

interface CommentsSheetProps {
  post: SocialPost | null;
  currentUser: {
    uid: string;
    name: string;
    photoUrl: string;
  };
  onClose: () => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function CommentsSheet({ post, currentUser, onClose }: CommentsSheetProps) {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [isPrivateComment, setIsPrivateComment] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!post || !currentUser.uid) return;
    setLoading(true);
    setDraft('');
    setIsPrivateComment(false);
    setErrorMsg(null);

    const unsub = subscribeToPostComments(post.id, post.authorId, currentUser.uid, (list) => {
      setComments(list);
      setLoading(false);
    });

    return () => unsub();
  }, [post?.id, post?.authorId, currentUser.uid]);

  if (!post) return null;

  const verifiedUid = auth.currentUser?.uid || '';
  const isPostAuthor = checkIsPostAuthor(post, currentUser.uid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await addPostComment(post, currentUser, trimmed, isPostAuthor ? false : isPrivateComment);
      setDraft('');
    } catch {
      setErrorMsg('Could not send comment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (comment: PostComment) => {
    if (deletingId) return;
    const canDeleteComment = Boolean(
      verifiedUid &&
      verifiedUid === currentUser.uid &&
      (comment.authorId === verifiedUid || isPostAuthor)
    );
    if (!canDeleteComment) return;

    setDeletingId(comment.id);
    setErrorMsg(null);
    try {
      await deletePostComment(post, comment);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete comment.');
    } finally {
      setDeletingId(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#141414] border border-[#262626] text-white rounded-t-[24px] sm:rounded-[24px] max-h-[82dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle & Header */}
        <div className="relative z-10 pt-2.5 pb-3 px-4 border-b border-[#262626] shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#3F3F46] mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-bold text-white">Comments</h3>
              <p className="text-[11px] text-[#A1A1AA]">
                {post.visibility === 'private'
                  ? `Private post · ${post.authorName}'s crewmates`
                  : `Public post by ${post.authorName}`}
              </p>
            </div>
            <button
              type="button"
              data-haptic="light"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
              aria-label="Close comments"
            >
              <X size={15} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Comments List */}
        <div className="relative z-10 flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5 no-scrollbar">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-[#1C1C1E] border border-[#52525B] text-white text-[12px]">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-10 flex items-center justify-center text-[#A1A1AA] gap-2 text-[12.5px]">
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-white" />
              <span>Loading comments...</span>
            </div>
          ) : comments.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-[13.5px] font-bold text-white">No comments yet</p>
              <p className="text-[12px] text-[#A1A1AA]">
                Leave a public cheer or send a private note to {post.authorName}.
              </p>
            </div>
          ) : (
            comments.map((c) => {
              const canDelete = Boolean(
                verifiedUid &&
                verifiedUid === currentUser.uid &&
                (c.authorId === verifiedUid || isPostAuthor)
              );
              return (
                <div key={c.id} className="flex items-start gap-2.5 group">
                  <RtAvatar src={c.authorPhotoUrl} alt={c.authorName} size={30} className="shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[12.5px] font-bold text-white truncate">
                        {c.authorName}
                      </span>
                      <span className="text-[11px] text-[#71717A] tabular-nums">
                        {formatRelativeTime(c.createdAt)}
                      </span>
                      {c.isPrivate && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#A1A1AA]">
                          <Lock size={10} strokeWidth={1.75} />
                          <span>Private to author</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#E4E4E7] leading-relaxed break-words mt-0.5">
                      {c.text}
                    </p>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      data-haptic="warning"
                      disabled={deletingId === c.id}
                      onClick={() => handleDelete(c)}
                      className="p-1.5 text-[#71717A] hover:text-white transition-colors shrink-0 cursor-pointer"
                      title="Delete comment"
                      aria-label="Delete comment"
                    >
                      {deletingId === c.id ? (
                        <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                      ) : (
                        <Trash2 size={13} strokeWidth={1.75} />
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Comment Composer with Public / Private toggle */}
        <form
          onSubmit={handleSubmit}
          className="relative z-10 border-t border-[#262626] px-4 pt-2.5 pb-[max(0.85rem,var(--safe-bottom))] bg-[#141414] space-y-2 shrink-0"
        >
          {!isPostAuthor && (
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 rounded-full bg-[#1C1C1E] border border-[#262626]">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setIsPrivateComment(false)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer',
                    !isPrivateComment
                      ? 'bg-white text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-white'
                  )}
                >
                  <Globe size={11} strokeWidth={1.75} />
                  <span>Public</span>
                </button>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setIsPrivateComment(true)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer',
                    isPrivateComment
                      ? 'bg-white text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-white'
                  )}
                >
                  <Lock size={11} strokeWidth={1.75} />
                  <span>Private</span>
                </button>
              </div>
              <span className="text-[10.5px] text-[#71717A] truncate">
                {isPrivateComment
                  ? `Only ${post.authorName} & you see this`
                  : 'Visible to everyone viewing this post'}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <RtAvatar
              src={currentUser.photoUrl}
              alt={currentUser.name}
              size={30}
              className="shrink-0"
            />
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={500}
              placeholder={
                isPrivateComment && !isPostAuthor
                  ? `Send private note to ${post.authorName}...`
                  : 'Add a comment...'
              }
              className="flex-1 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] px-4 text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
            />
            <button
              type="submit"
              data-haptic="medium"
              disabled={!draft.trim() || submitting}
              className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer',
                draft.trim() && !submitting
                  ? 'bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] active:scale-95'
                  : 'bg-[#1C1C1E] border border-[#262626] text-[#71717A] cursor-not-allowed'
              )}
              aria-label="Send comment"
            >
              {submitting ? <Loader2 size={15} strokeWidth={1.75} className="animate-spin" /> : <Send size={15} strokeWidth={1.75} />}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
