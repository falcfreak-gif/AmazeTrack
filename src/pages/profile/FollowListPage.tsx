import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { RtInput } from '@/src/components/ui/Input';
import { AppToast } from '@/src/components/ui/AppToast';
import {
  cancelFollowRequest,
  followAthlete,
  removeFollower,
  subscribeToFollowers,
  subscribeToFollowing,
  subscribeToOutgoingFollowRequests,
  unfollowAthlete,
  type FollowEdge,
} from '@/src/services/followService';
import { isMutualFollower, resolveFollowRelationState } from '@/src/utils/followLogic';
import {
  Clock,
  MessageSquare,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface FollowListPageProps {
  mode: 'followers' | 'following';
}

export function FollowListPage({ mode }: FollowListPageProps) {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [myProfileName, setMyProfileName] = useState<string>(
    () => localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || 'Runner'
  );
  const [myProfilePhoto, setMyProfilePhoto] = useState<string>(
    () => localStorage.getItem('rt_user_photo_url') || auth.currentUser?.photoURL || ''
  );

  const [followersList, setFollowersList] = useState<FollowEdge[]>([]);
  const [followingList, setFollowingList] = useState<FollowEdge[]>([]);
  const [outgoingRequestedIds, setOutgoingRequestedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [busyTargetId, setBusyTargetId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setCurrentUser(u);
      if (u) {
        getDoc(doc(db, 'users', u.uid))
          .then((snap) => {
            if (snap.exists()) {
              const data = snap.data() as any;
              if (data.name) setMyProfileName(data.name);
              if (typeof data.photoUrl === 'string') setMyProfilePhoto(data.photoUrl);
            }
          })
          .catch(() => {});
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowersList([]);
      setFollowingList([]);
      setOutgoingRequestedIds(new Set());
      setLoading(false);
      return;
    }

    setLoading(true);
    let resolvedFollowers = false;
    let resolvedFollowing = false;

    const finishLoad = () => {
      if (resolvedFollowers && resolvedFollowing) {
        setLoading(false);
      }
    };

    const unsubFollowers = subscribeToFollowers(
      currentUser.uid,
      (list) => {
        setFollowersList(list);
        resolvedFollowers = true;
        finishLoad();
      },
      () => {
        resolvedFollowers = true;
        finishLoad();
      }
    );

    const unsubFollowing = subscribeToFollowing(
      currentUser.uid,
      (list) => {
        setFollowingList(list);
        resolvedFollowing = true;
        finishLoad();
      },
      () => {
        resolvedFollowing = true;
        finishLoad();
      }
    );

    const unsubOutgoing = subscribeToOutgoingFollowRequests(
      currentUser.uid,
      setOutgoingRequestedIds
    );

    return () => {
      unsubFollowers();
      unsubFollowing();
      unsubOutgoing();
    };
  }, [currentUser?.uid]);

  const uid = currentUser?.uid || '';
  const followerIds = useMemo(() => new Set(followersList.map((e) => e.userId)), [followersList]);
  const followingIds = useMemo(() => new Set(followingList.map((e) => e.userId)), [followingList]);

  const baseList = mode === 'followers' ? followersList : followingList;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter((edge) => edge.name.toLowerCase().includes(q));
  }, [baseList, searchQuery]);

  const handleFollowBackOrCancel = async (edge: FollowEdge) => {
    if (!uid || !edge.userId || busyTargetId) return;
    const relation = resolveFollowRelationState({
      viewerUid: uid,
      targetUid: edge.userId,
      followingIds,
      outgoingRequestedIds,
    });
    setBusyTargetId(edge.userId);
    try {
      if (relation === 'requested') {
        await cancelFollowRequest(edge.userId);
        showToast(`Cancelled request to ${edge.name}.`);
      } else if (relation === 'none') {
        const res = await followAthlete(
          { uid: edge.userId, name: edge.name, photoUrl: edge.photoUrl },
          { uid, name: myProfileName, photoUrl: myProfilePhoto }
        );
        showToast(
          res === 'requested'
            ? `Follow request sent to ${edge.name}.`
            : `Now following ${edge.name}.`
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not update follow status.');
    } finally {
      setBusyTargetId(null);
    }
  };

  const handleRemoveFollower = async (edge: FollowEdge) => {
    if (!edge.userId || busyTargetId) return;
    setBusyTargetId(edge.userId);
    try {
      await removeFollower(edge.userId);
      showToast(`Removed ${edge.name} from followers.`);
    } catch {
      showToast('Could not remove follower right now.');
    } finally {
      setBusyTargetId(null);
    }
  };

  const handleUnfollow = async (edge: FollowEdge) => {
    if (!edge.userId || busyTargetId) return;
    setBusyTargetId(edge.userId);
    try {
      await unfollowAthlete(edge.userId);
      showToast(`Unfollowed ${edge.name}.`);
    } catch {
      showToast('Could not unfollow right now.');
    } finally {
      setBusyTargetId(null);
    }
  };

  const pageTitle = mode === 'followers' ? 'Followers' : 'Following';
  const alternatePath = mode === 'followers' ? '/profile/following' : '/profile/followers';
  const alternateLabel =
    mode === 'followers'
      ? `Following (${followingList.length})`
      : `Followers (${followersList.length})`;

  return (
    <div className="flex flex-col min-h-full bg-[#0A0A0A] text-white">
      <TopAppBar
        title={`${pageTitle} (${baseList.length})`}
        showBack
        rightElement={
          <button
            type="button"
            data-haptic="selection"
            onClick={() => navigate(alternatePath, { replace: true })}
            className="h-9 px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[12px] font-medium text-[#D4D4D8] hover:text-white cursor-pointer whitespace-nowrap transition-colors"
          >
            {alternateLabel}
          </button>
        }
      />

      <AppToast message={toastMsg} position="top" onDismiss={() => setToastMsg(null)} />

      <div className="px-4 sm:px-6 py-4 pb-10 max-w-2xl w-full mx-auto space-y-3.5">
        {/* Search Bar */}
        <div className="relative w-full">
          <RtInput
            placeholder={mode === 'followers' ? 'Search followers...' : 'Search following...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-9 text-[13.5px] h-10 rounded-xl"
          />
          <Search
            size={15}
            strokeWidth={1.6}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
          />
          {searchQuery && (
            <button
              type="button"
              data-haptic="light"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md text-[#71717A] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#71717A]">
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span className="text-[12.5px]">Loading {mode}...</span>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="rounded-2xl bg-[#141414] border border-[#262626] py-14 px-6 text-center">
            <Users size={26} strokeWidth={1.5} className="mx-auto text-[#71717A] mb-2.5" />
            <p className="text-[15px] font-semibold text-white">
              {searchQuery
                ? `No matching runners for "${searchQuery}"`
                : mode === 'followers'
                  ? 'No followers yet'
                  : 'Not following anyone yet'}
            </p>
            <p className="text-[12.5px] text-[#71717A] mt-1 max-w-xs mx-auto leading-relaxed">
              {searchQuery
                ? 'Try searching a different name.'
                : mode === 'followers'
                  ? 'Athletes who follow your profile will appear here.'
                  : 'Discover athletes in Connections or Run Moments to follow them.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                data-haptic="selection"
                onClick={() => navigate('/connections')}
                className="mt-4 h-9 px-4 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold cursor-pointer transition-colors"
              >
                Discover Athletes
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-[#141414] border border-[#262626] divide-y divide-[#222224] overflow-hidden">
            {filteredList.map((edge) => {
              const isBusy = busyTargetId === edge.userId;
              const mutual = isMutualFollower(edge.userId, followerIds, followingIds, uid);
              const relation = resolveFollowRelationState({
                viewerUid: uid,
                targetUid: edge.userId,
                followingIds,
                outgoingRequestedIds,
              });

              return (
                <div
                  key={edge.userId}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <RtAvatar src={edge.photoUrl} alt={edge.name} size={42} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-white truncate leading-tight">
                        {edge.name}
                      </p>
                      <p className="text-[11.5px] text-[#71717A] truncate mt-0.5">
                        {mutual
                          ? 'Mutual · Ready for Duo & Chat'
                          : mode === 'followers'
                            ? 'Follows you'
                            : 'Following'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {mode === 'followers' && relation === 'none' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        data-haptic="selection"
                        onClick={() => handleFollowBackOrCancel(edge)}
                        className="h-9 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <UserPlus size={12.5} strokeWidth={1.8} />
                        <span>Follow back</span>
                      </button>
                    )}

                    {mode === 'followers' && relation === 'requested' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        data-haptic="light"
                        onClick={() => handleFollowBackOrCancel(edge)}
                        className="h-9 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[12px] font-medium text-[#A1A1AA] hover:text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Clock size={12} strokeWidth={1.7} />
                        <span>Requested</span>
                      </button>
                    )}

                    {mutual && (
                      <button
                        type="button"
                        data-haptic="light"
                        onClick={() => navigate(`/chat?partnerId=${edge.userId}`)}
                        aria-label={`Chat with ${edge.name}`}
                        className="h-9 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[12px] font-medium text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />
                        <span>Chat</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      data-haptic="light"
                      onClick={() =>
                        mode === 'followers'
                          ? handleRemoveFollower(edge)
                          : handleUnfollow(edge)
                      }
                      className="h-9 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[12px] font-medium text-[#D4D4D8] hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {isBusy ? '...' : mode === 'followers' ? 'Remove' : 'Unfollow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
