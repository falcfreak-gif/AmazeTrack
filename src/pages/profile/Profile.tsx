import React, { useState, useEffect, useMemo, useRef, ErrorInfo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { logoutAthlete } from '@/src/utils/authUtils';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { CountryFlag } from '@/src/components/ui/CountryFlag';
import { CountryPickerModal } from '@/src/components/ui/CountryPickerModal';
import { EditProfileModal } from '@/src/components/profile/EditProfileModal';
import { ResetActivityModal } from '@/src/components/profile/ResetActivityModal';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { AppToast } from '@/src/components/ui/AppToast';
import { CreatePostModal } from '@/src/components/feed/CreatePostModal';
import { PostCard } from '@/src/components/feed/PostCard';
import { CommentsSheet } from '@/src/components/feed/CommentsSheet';
import { detectUserCountry, getCountryName, CountryInfo } from '@/src/utils/countryUtils';
import { subscribeToUserOwnPosts } from '@/src/services/postService';
import type { SocialPost } from '@/src/types/post';
import {
  calculateAthleteLevel,
  RunningLevel,
  Gender,
  WorkoutGoalCategory,
  FitnessExperience,
  WORKOUT_GOAL_LABELS,
} from '@/src/types/user';
import {
  isHapticsEnabled,
  setHapticsEnabled,
  onHapticsPreferenceChange,
} from '@/src/utils/haptics';
import {
  cancelFollowRequest,
  followAthlete,
  markFollowNotificationsRead,
  respondToFollowRequest,
  subscribeToAccountPrivacy,
  subscribeToFollowNotifications,
  subscribeToFollowers,
  subscribeToFollowing,
  subscribeToIncomingFollowRequests,
  subscribeToOutgoingFollowRequests,
  unfollowAthlete,
  updateAccountPrivacy,
  type FollowEdge,
  type FollowNotificationItem,
  type FollowRequestItem,
} from '@/src/services/followService';
import { resolveFollowRelationState } from '@/src/utils/followLogic';
import {
  Activity,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Footprints,
  Gauge,
  Globe,
  Grid3X3,
  Layers,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Route,
  Settings,
  UserPlus,
  Vibrate,
  X,
} from 'lucide-react';

interface RunRecord {
  id: string;
  distance: number;
  duration: number;
  calories?: number;
  pace?: number;
  date: any;
  type?: string;
  route?: any[];
}

const safeGetStorage = (key: string, fallback: string = ''): string => {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};

const safeSetStorage = (key: string, val: string): void => {
  try {
    localStorage.setItem(key, val);
  } catch {}
};

function formatRelativeTime(ts: number): string {
  if (!ts) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ProfileErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'An unexpected error occurred' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Profile caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col min-h-full bg-[#0A0A0A] text-white p-6 items-center justify-center text-center">
          <div className="w-12 h-12 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-center text-white mb-4">
            <Activity size={22} strokeWidth={1.6} />
          </div>
          <h2 className="text-[18px] font-semibold text-white mb-1.5">Profile</h2>
          <p className="text-[13.5px] text-[#A1A1AA] max-w-xs mb-5">
            We encountered a temporary loading issue displaying your profile.
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              window.location.reload();
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[13.5px] active:scale-95 transition-all cursor-pointer"
          >
            <RotateCcw size={15} strokeWidth={1.75} />
            <span>Reload</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Profile() {
  return (
    <ProfileErrorBoundary>
      <ProfileContent />
    </ProfileErrorBoundary>
  );
}

function ProfileContent() {
  const navigate = useNavigate();
  const postsGridRef = useRef<HTMLDivElement | null>(null);

  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [ownPosts, setOwnPosts] = useState<SocialPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState<boolean>(true);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [isCreatePostOpen, setIsCreatePostOpen] = useState<boolean>(false);

  const [country, setCountry] = useState<string>(() => {
    try {
      return safeGetStorage('rt_user_country') || detectUserCountry();
    } catch {
      return 'US';
    }
  });
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isActivityOpen, setIsActivityOpen] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());
  const [isPrivateAccount, setIsPrivateAccount] = useState<boolean>(false);
  const [privacyBusy, setPrivacyBusy] = useState<boolean>(false);

  const [followersList, setFollowersList] = useState<FollowEdge[]>([]);
  const [followingList, setFollowingList] = useState<FollowEdge[]>([]);
  const [outgoingRequestedIds, setOutgoingRequestedIds] = useState<Set<string>>(new Set());
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRequestItem[]>([]);
  const [followNotifications, setFollowNotifications] = useState<FollowNotificationItem[]>([]);

  const [followActionTargetId, setFollowActionTargetId] = useState<string | null>(null);
  const [requestActionId, setRequestActionId] = useState<string | null>(null);

  useEffect(() => {
    const unsubHaptics = onHapticsPreferenceChange(setHapticsOn);
    return () => {
      unsubHaptics();
    };
  }, []);

  const [uid, setUid] = useState<string>(() => auth.currentUser?.uid || '');
  const [userName, setUserName] = useState<string>(() => {
    return safeGetStorage('rt_user_display_name') || auth.currentUser?.displayName || 'Runner';
  });
  const [userBio, setUserBio] = useState<string>(() => safeGetStorage('rt_user_bio', ''));
  const [userPhoto, setUserPhoto] = useState<string>(() => {
    return safeGetStorage('rt_user_photo_url') || auth.currentUser?.photoURL || '';
  });
  const [userEmail, setUserEmail] = useState<string>(() => auth.currentUser?.email || '');

  const [age, setAge] = useState<number>(() => Number(safeGetStorage('rt_user_age', '25')) || 25);
  const [height, setHeight] = useState<number>(() => Number(safeGetStorage('rt_user_height', '175')) || 175);
  const [weight, setWeight] = useState<number>(() => Number(safeGetStorage('rt_user_weight', '70')) || 70);
  const [gender, setGender] = useState<Gender>('prefer_not_to_say');
  const [weeklyGoalKm, setWeeklyGoalKm] = useState<number>(() => Number(safeGetStorage('rt_user_weekly_goal', '25')) || 25);
  const [weeklyWorkoutsTarget, setWeeklyWorkoutsTarget] = useState<number>(
    () => Number(safeGetStorage('rt_user_weekly_workouts', '4')) || 4
  );
  const [fitnessExperience, setFitnessExperience] = useState<FitnessExperience>(
    () => (safeGetStorage('rt_user_fitness_experience', 'beginner') as FitnessExperience) || 'beginner'
  );
  const [workoutCategories, setWorkoutCategories] = useState<WorkoutGoalCategory[]>(() => {
    try {
      const raw = safeGetStorage('rt_user_workout_categories');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ['general_fitness'];
  });

  useEffect(() => {
    let unsubRuns: (() => void) | null = null;
    let unsubOwnPosts: (() => void) | null = null;
    let unsubPrivacy: (() => void) | null = null;
    let unsubFollowers: (() => void) | null = null;
    let unsubFollowing: (() => void) | null = null;
    let unsubOutgoingReq: (() => void) | null = null;
    let unsubIncomingReq: (() => void) | null = null;
    let unsubFollowNotifs: (() => void) | null = null;

    const cleanupSecondaryListeners = () => {
      unsubOwnPosts?.();
      unsubOwnPosts = null;
      unsubPrivacy?.();
      unsubPrivacy = null;
      unsubFollowers?.();
      unsubFollowers = null;
      unsubFollowing?.();
      unsubFollowing = null;
      unsubOutgoingReq?.();
      unsubOutgoingReq = null;
      unsubIncomingReq?.();
      unsubIncomingReq = null;
      unsubFollowNotifs?.();
      unsubFollowNotifs = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        if (unsubRuns) {
          unsubRuns();
          unsubRuns = null;
        }
        cleanupSecondaryListeners();
        setUid('');
        setOwnPosts([]);
        setLoadingPosts(false);
        setFollowersList([]);
        setFollowingList([]);
        setOutgoingRequestedIds(new Set());
        setIncomingFollowRequests([]);
        setFollowNotifications([]);
        setIsPrivateAccount(false);
        return;
      }

      const nextUid = user.uid;
      setUid(nextUid);
      setUserEmail(user.email || '');
      setLoadingPosts(true);

      getDoc(doc(db, 'users', nextUid))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data.name) {
              setUserName(data.name);
              safeSetStorage('rt_user_display_name', data.name);
            }
            if (typeof data.bio === 'string') {
              setUserBio(data.bio);
              safeSetStorage('rt_user_bio', data.bio);
            }
            if (data.photoUrl) {
              setUserPhoto(data.photoUrl);
              safeSetStorage('rt_user_photo_url', data.photoUrl);
            }
            if (data.country) {
              setCountry(data.country);
              safeSetStorage('rt_user_country', data.country);
            } else {
              const detected = detectUserCountry();
              setCountry(detected);
              safeSetStorage('rt_user_country', detected);
              updateDoc(doc(db, 'users', nextUid), { country: detected }).catch(() => {});
            }
            if (data.age) {
              setAge(Number(data.age));
              safeSetStorage('rt_user_age', String(data.age));
            }
            if (data.height) {
              setHeight(Number(data.height));
              safeSetStorage('rt_user_height', String(data.height));
            }
            if (data.weight) {
              setWeight(Number(data.weight));
              safeSetStorage('rt_user_weight', String(data.weight));
            }
            if (data.gender) setGender(data.gender);
            if (data.weeklyGoalKm) {
              setWeeklyGoalKm(Number(data.weeklyGoalKm));
              safeSetStorage('rt_user_weekly_goal', String(data.weeklyGoalKm));
            }
            if (data.weeklyWorkoutsTarget) {
              setWeeklyWorkoutsTarget(Number(data.weeklyWorkoutsTarget));
              safeSetStorage('rt_user_weekly_workouts', String(data.weeklyWorkoutsTarget));
            }
            if (data.fitnessExperience || data.runningLevel) {
              const exp = (data.fitnessExperience || data.runningLevel) as FitnessExperience;
              setFitnessExperience(exp);
              safeSetStorage('rt_user_fitness_experience', exp);
            }
            if (Array.isArray(data.workoutCategories) && data.workoutCategories.length > 0) {
              setWorkoutCategories(data.workoutCategories as WorkoutGoalCategory[]);
              safeSetStorage('rt_user_workout_categories', JSON.stringify(data.workoutCategories));
            } else if (data.primaryGoal) {
              const cats = [data.primaryGoal as WorkoutGoalCategory];
              setWorkoutCategories(cats);
              safeSetStorage('rt_user_workout_categories', JSON.stringify(cats));
            }
            if (typeof data.isPrivateAccount === 'boolean') {
              setIsPrivateAccount(data.isPrivateAccount);
            }
          }
        })
        .catch((e) => {
          console.warn('Could not fetch user profile:', e);
        });

      cleanupSecondaryListeners();
      unsubPrivacy = subscribeToAccountPrivacy(nextUid, setIsPrivateAccount);
      unsubFollowers = subscribeToFollowers(nextUid, setFollowersList);
      unsubFollowing = subscribeToFollowing(nextUid, setFollowingList);
      unsubOutgoingReq = subscribeToOutgoingFollowRequests(nextUid, setOutgoingRequestedIds);
      unsubIncomingReq = subscribeToIncomingFollowRequests(nextUid, setIncomingFollowRequests);
      unsubFollowNotifs = subscribeToFollowNotifications(nextUid, setFollowNotifications);
      unsubOwnPosts = subscribeToUserOwnPosts(
        nextUid,
        (postsList) => {
          setOwnPosts(postsList);
          setLoadingPosts(false);
        },
        () => {
          setLoadingPosts(false);
        }
      );

      if (unsubRuns) unsubRuns();
      const runsRef = collection(db, 'users', nextUid, 'runs');
      const q = query(runsRef, orderBy('date', 'desc'));

      unsubRuns = onSnapshot(
        q,
        (snapshot) => {
          const records: RunRecord[] = [];
          snapshot.forEach((d) => {
            records.push({ id: d.id, ...d.data() } as RunRecord);
          });
          setRuns(records);
        },
        () => {
          getDocs(runsRef)
            .then((snapshot) => {
              const records: RunRecord[] = [];
              snapshot.forEach((d) => {
                records.push({ id: d.id, ...d.data() } as RunRecord);
              });
              setRuns(records);
            })
            .catch(() => {});
        }
      );
    });

    const handleProfileSync = (e: Event) => {
      const custom = e as CustomEvent<{
        name?: string;
        bio?: string;
        photoUrl?: string;
        country?: string;
        age?: number;
        height?: number;
        weight?: number;
        gender?: Gender;
        runningLevel?: RunningLevel;
        weeklyGoalKm?: number;
        workoutCategories?: WorkoutGoalCategory[];
        weeklyWorkoutsTarget?: number;
        fitnessExperience?: FitnessExperience;
      }>;
      if (custom.detail) {
        if (custom.detail.name) setUserName(custom.detail.name);
        if (custom.detail.bio !== undefined) setUserBio(custom.detail.bio);
        if (custom.detail.photoUrl !== undefined) setUserPhoto(custom.detail.photoUrl);
        if (custom.detail.country) setCountry(custom.detail.country);
        if (custom.detail.age) setAge(custom.detail.age);
        if (custom.detail.height) setHeight(custom.detail.height);
        if (custom.detail.weight) setWeight(custom.detail.weight);
        if (custom.detail.gender) setGender(custom.detail.gender);
        if (custom.detail.weeklyGoalKm) setWeeklyGoalKm(custom.detail.weeklyGoalKm);
        if (custom.detail.workoutCategories && custom.detail.workoutCategories.length > 0) {
          setWorkoutCategories(custom.detail.workoutCategories);
        }
        if (custom.detail.weeklyWorkoutsTarget) {
          setWeeklyWorkoutsTarget(custom.detail.weeklyWorkoutsTarget);
        }
        if (custom.detail.fitnessExperience) {
          setFitnessExperience(custom.detail.fitnessExperience);
        }
      }
    };
    window.addEventListener('run8_profile_updated', handleProfileSync);

    return () => {
      unsubAuth();
      if (unsubRuns) unsubRuns();
      cleanupSecondaryListeners();
      window.removeEventListener('run8_profile_updated', handleProfileSync);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  const handleCountrySelect = async (selected: CountryInfo) => {
    if (!auth.currentUser) return;
    setCountry(selected.code);
    safeSetStorage('rt_user_country', selected.code);
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), { country: selected.code });
    } catch (e) {
      console.error('Error updating user country:', e);
    }
  };

  const handleProfileUpdated = (updated: {
    name: string;
    bio?: string;
    photoUrl: string;
    country: string;
    age?: number;
    height?: number;
    weight?: number;
    gender?: Gender;
    runningLevel?: RunningLevel;
    weeklyGoalKm?: number;
    workoutCategories?: WorkoutGoalCategory[];
    weeklyWorkoutsTarget?: number;
    fitnessExperience?: FitnessExperience;
  }) => {
    setUserName(updated.name);
    if (updated.bio !== undefined) setUserBio(updated.bio);
    setUserPhoto(updated.photoUrl);
    setCountry(updated.country);
    if (updated.age !== undefined) setAge(updated.age);
    if (updated.height !== undefined) setHeight(updated.height);
    if (updated.weight !== undefined) setWeight(updated.weight);
    if (updated.gender) setGender(updated.gender);
    if (updated.weeklyGoalKm !== undefined) setWeeklyGoalKm(updated.weeklyGoalKm);
    if (updated.workoutCategories && updated.workoutCategories.length > 0) {
      setWorkoutCategories(updated.workoutCategories);
    }
    if (updated.weeklyWorkoutsTarget !== undefined) {
      setWeeklyWorkoutsTarget(updated.weeklyWorkoutsTarget);
    }
    if (updated.fitnessExperience) {
      setFitnessExperience(updated.fitnessExperience);
    }
    showToast('Profile updated.');
  };

  const handleLogout = async () => {
    await logoutAthlete();
  };

  const handleActivityResetComplete = () => {
    setRuns([]);
    safeSetStorage('rt_user_level', 'beginner');
    window.dispatchEvent(
      new CustomEvent('run8_profile_updated', {
        detail: { runningLevel: 'beginner', activityReset: true },
      })
    );
    showToast('Activity reset. Profile details kept.');
  };

  const handleAccountPrivacyChange = async (nextPrivate: boolean) => {
    const activeUid = auth.currentUser?.uid;
    if (!activeUid || privacyBusy || nextPrivate === isPrivateAccount) return;
    const prev = isPrivateAccount;
    setIsPrivateAccount(nextPrivate);
    setPrivacyBusy(true);
    try {
      await updateAccountPrivacy(activeUid, nextPrivate);
      showToast(
        nextPrivate
          ? 'Account set to Private — new followers need approval'
          : 'Account set to Public — anyone can follow'
      );
    } catch {
      setIsPrivateAccount(prev);
      showToast('Could not update account privacy right now.');
    } finally {
      setPrivacyBusy(false);
    }
  };

  const followingIds = useMemo(
    () => new Set(followingList.map((e) => e.userId)),
    [followingList]
  );

  const handleToggleFollowActor = async (actor: { uid: string; name: string; photoUrl?: string }) => {
    if (!uid || !actor.uid || actor.uid === uid || followActionTargetId) return;
    const relation = resolveFollowRelationState({
      viewerUid: uid,
      targetUid: actor.uid,
      followingIds,
      outgoingRequestedIds,
    });
    setFollowActionTargetId(actor.uid);
    try {
      if (relation === 'following') {
        await unfollowAthlete(actor.uid);
        showToast(`Unfollowed ${actor.name}.`);
      } else if (relation === 'requested') {
        await cancelFollowRequest(actor.uid);
        showToast(`Cancelled request to ${actor.name}.`);
      } else {
        const res = await followAthlete(
          { uid: actor.uid, name: actor.name, photoUrl: actor.photoUrl },
          { uid, name: userName, photoUrl: userPhoto }
        );
        showToast(
          res === 'requested'
            ? `Follow request sent to ${actor.name}.`
            : `Now following ${actor.name}.`
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not update follow status.');
    } finally {
      setFollowActionTargetId(null);
    }
  };

  const handleRespondFollowRequest = async (req: FollowRequestItem, action: 'accept' | 'decline') => {
    if (!uid || requestActionId) return;
    setRequestActionId(req.requestId);
    try {
      await respondToFollowRequest(req, action, {
        uid,
        name: userName,
        photoUrl: userPhoto,
      });
      showToast(
        action === 'accept'
          ? `${req.fromUserName} is now following you.`
          : `Declined follow request from ${req.fromUserName}.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not respond to follow request.');
    } finally {
      setRequestActionId(null);
    }
  };

  const handleOpenActivity = () => {
    setIsActivityOpen(true);
    const unreadIds = followNotifications.filter((n) => !n.read).map((n) => n.id);
    if (uid && unreadIds.length > 0) {
      markFollowNotificationsRead(uid, unreadIds).catch(() => {});
    }
  };

  const handleShareProfile = async () => {
    const shareUrl = window.location.origin;
    const shareText = `Follow ${userName || 'me'} on AmazeTrack (${followersList.length} followers · ${ownPosts.length} run posts)`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${userName || 'Athlete'} · AmazeTrack`,
          text: shareText,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fall back to clipboard if user cancels or share fails
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} — ${shareUrl}`);
        showToast('Profile link copied to clipboard.');
        return;
      }
    } catch {}
    showToast('Ready to share from your browser bar.');
  };

  const stats = useMemo(() => {
    let totalDistance = 0;
    let totalDuration = 0;
    let paceValidDistance = 0;
    let paceValidDuration = 0;
    let longestRun = 0;
    let fastestPaceSec = Infinity;

    runs.forEach((r) => {
      const dist = typeof r.distance === 'number' && !isNaN(r.distance) ? r.distance : 0;
      const dur = typeof r.duration === 'number' && !isNaN(r.duration) ? r.duration : 0;
      const isVehicleFlagged = Boolean((r as any).hasHumanLimitViolation);

      totalDistance += dist;
      totalDuration += dur;

      if (dist > longestRun) longestRun = dist;

      if (dist >= 0.05 && dur >= 5 && !isVehicleFlagged) {
        const paceSec = dur / dist;
        if (paceSec >= 105 && paceSec <= 2700) {
          paceValidDistance += dist;
          paceValidDuration += dur;
          if (dist >= 0.1 && paceSec < fastestPaceSec) {
            fastestPaceSec = paceSec;
          }
        }
      }
    });

    return {
      totalRuns: runs.length,
      totalDistance,
      totalDuration,
      paceValidDistance,
      paceValidDuration,
      longestRun,
      fastestPaceSec: fastestPaceSec === Infinity ? 0 : fastestPaceSec,
    };
  }, [runs]);

  const performanceLevel = useMemo(
    () => calculateAthleteLevel(stats.totalDistance),
    [stats.totalDistance]
  );

  const unreadActivityCount = useMemo(
    () =>
      incomingFollowRequests.length +
      followNotifications.filter((n) => !n.read).length,
    [incomingFollowRequests, followNotifications]
  );

  const selectedPost = useMemo(
    () => ownPosts.find((p) => p.id === selectedPostId) || null,
    [ownPosts, selectedPostId]
  );

  const activeCommentPost = useMemo(
    () => ownPosts.find((p) => p.id === activeCommentPostId) || null,
    [ownPosts, activeCommentPostId]
  );

  useEffect(() => {
    if (selectedPostId && !loadingPosts && !ownPosts.some((p) => p.id === selectedPostId)) {
      setSelectedPostId(null);
    }
    if (activeCommentPostId && !loadingPosts && !ownPosts.some((p) => p.id === activeCommentPostId)) {
      setActiveCommentPostId(null);
    }
  }, [ownPosts, selectedPostId, activeCommentPostId, loadingPosts]);

  const formatDuration = (totalSeconds: number) => {
    if (!totalSeconds || totalSeconds <= 0) return '0m';
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  };

  const formatPace = (secPerKm: number) => {
    if (!secPerKm || !isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 2700) return '--';
    const roundedSec = Math.round(secPerKm);
    const paceMin = Math.floor(roundedSec / 60);
    const paceSec = roundedSec % 60;
    return `${paceMin}:${paceSec.toString().padStart(2, '0')}`;
  };

  const overallAvgPace =
    stats.paceValidDistance > 0
      ? formatPace(stats.paceValidDuration / stats.paceValidDistance)
      : stats.totalDistance > 0
      ? formatPace(stats.totalDuration / stats.totalDistance)
      : '--';

  const currentActorProfile = {
    uid,
    name: userName || 'Runner',
    photoUrl: userPhoto || auth.currentUser?.photoURL || '',
  };

  const bioSummaryLine =
    userBio.trim() ||
    `${age} YO! · ${performanceLevel.title} · ${getCountryName(country)}`;

  return (
    <div className="flex flex-col min-h-full bg-[#0A0A0A] text-white pb-12">
      <TopAppBar
        leftElement={
          <div className="flex items-center gap-2 min-w-0">
            {isPrivateAccount && (
              <Lock size={14} strokeWidth={1.8} className="text-[#A1A1AA] shrink-0" />
            )}
            <h1 className="text-[18px] font-bold text-white tracking-tight truncate font-display">
              {userName || 'Runner'}
            </h1>
          </div>
        }
        rightElement={
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-haptic="light"
              onClick={handleOpenActivity}
              aria-label="Follow activity and requests"
              className="relative w-11 h-11 rounded-xl flex items-center justify-center text-white hover:bg-[#141414] active:scale-95 transition-all cursor-pointer"
            >
              <Bell size={20} strokeWidth={1.8} />
              {unreadActivityCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2554C6] text-white text-[10px] font-bold flex items-center justify-center leading-none border border-[#0A0A0A]">
                  {unreadActivityCount > 9 ? '9+' : unreadActivityCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-haptic="light"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Open profile settings"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-white hover:bg-[#141414] active:scale-95 transition-all cursor-pointer"
            >
              <Settings size={20} strokeWidth={1.8} />
            </button>
          </div>
        }
      />

      <div className="pt-4">
        {/* 1. Instagram-Style Profile Header */}
        <section className="px-4 sm:px-6 space-y-3.5">
          <div className="flex items-center gap-5">
            {/* Avatar with + badge */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="block rounded-full cursor-pointer active:scale-95 transition-transform"
                aria-label="Edit profile photo"
              >
                <RtAvatar
                  src={userPhoto || auth.currentUser?.photoURL || ''}
                  alt={userName || 'Runner'}
                  size={78}
                  className="ring-1 ring-[#262626]"
                />
              </button>
              <button
                type="button"
                data-haptic="medium"
                onClick={() => setIsCreatePostOpen(true)}
                aria-label="Create new run post"
                title="Create new run post"
                className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-white text-[#0A0A0A] border-2 border-[#0A0A0A] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.5} />
              </button>
            </div>

            {/* Display Name + 3-column Stats (posts | followers | following) */}
            <div className="flex-1 min-w-0 space-y-2">
              <h2 className="font-display text-[15px] font-semibold text-white truncate">
                {userName || 'Runner'}
              </h2>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() =>
                    postsGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="text-left py-1 rounded-lg hover:bg-[#141414] transition-colors cursor-pointer min-h-[44px] flex flex-col justify-center"
                >
                  <span className="font-sans text-[17px] font-bold text-white leading-tight tabular-nums">
                    {ownPosts.length}
                  </span>
                  <span className="text-[12px] text-[#A1A1AA] leading-tight mt-0.5">
                    posts
                  </span>
                </button>

                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => navigate('/profile/followers')}
                  className="text-left py-1 rounded-lg hover:bg-[#141414] transition-colors cursor-pointer min-h-[44px] flex flex-col justify-center"
                >
                  <span className="font-sans text-[17px] font-bold text-white leading-tight tabular-nums">
                    {followersList.length}
                  </span>
                  <span className="text-[12px] text-[#A1A1AA] leading-tight mt-0.5">
                    followers
                  </span>
                </button>

                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => navigate('/profile/following')}
                  className="text-left py-1 rounded-lg hover:bg-[#141414] transition-colors cursor-pointer min-h-[44px] flex flex-col justify-center"
                >
                  <span className="font-sans text-[17px] font-bold text-white leading-tight tabular-nums">
                    {followingList.length}
                  </span>
                  <span className="text-[12px] text-[#A1A1AA] leading-tight mt-0.5">
                    following
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Bio */}
          <div className="space-y-1">
            <p className="text-[13.5px] text-white leading-snug break-words">
              {bioSummaryLine}
            </p>
          </div>

          {/* Side-by-side Edit profile + Share profile buttons */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              data-haptic="light"
              onClick={() => setIsEditProfileOpen(true)}
              className="h-9 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-white text-[13px] font-semibold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
            >
              Edit profile
            </button>
            <button
              type="button"
              data-haptic="light"
              onClick={handleShareProfile}
              className="h-9 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-white text-[13px] font-semibold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
            >
              Share profile
            </button>
          </div>
        </section>

        {/* 2. Instagram-Style Posts Grid */}
        <section ref={postsGridRef} className="mt-5">
          {/* Grid Divider / Active Posts Tab */}
          <div className="border-t border-b border-[#1F1F1F] flex items-center justify-center">
            <div className="h-11 px-8 flex items-center justify-center border-b-2 border-white text-white">
              <Grid3X3 size={19} strokeWidth={1.8} />
            </div>
          </div>

          {loadingPosts ? (
            <div className="grid grid-cols-3 gap-0.5 pt-0.5">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="aspect-square bg-[#141414] animate-pulse" />
              ))}
            </div>
          ) : ownPosts.length === 0 ? (
            <div className="py-14 px-6 text-center flex flex-col items-center">
              <div className="w-16 h-16 rounded-full border-2 border-[#262626] flex items-center justify-center text-white mb-4">
                <Camera size={28} strokeWidth={1.4} />
              </div>
              <h3 className="font-display text-[17px] font-semibold text-white">
                Share Run Moments
              </h3>
              <p className="text-[12.5px] text-[#A1A1AA] mt-1 max-w-[240px] leading-relaxed">
                When you post run photos or route maps, they will appear right here on your profile.
              </p>
              <button
                type="button"
                data-haptic="medium"
                onClick={() => setIsCreatePostOpen(true)}
                className="mt-4 h-9 px-4 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Plus size={14} strokeWidth={2.2} />
                <span>Share first post</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-0.5 pt-0.5">
              {ownPosts.map((post) => {
                const coverSlide = post.slides?.[0];
                const hasMultiple = (post.slides?.length || 0) > 1;
                const isFollowerOnly = post.visibility === 'private';
                return (
                  <button
                    key={post.id}
                    type="button"
                    data-haptic="selection"
                    onClick={() => setSelectedPostId(post.id)}
                    className="aspect-square bg-[#141414] relative overflow-hidden group cursor-pointer focus:outline-none"
                    aria-label={post.caption || 'View run post'}
                  >
                    {coverSlide?.imageUrl ? (
                      <img
                        src={coverSlide.imageUrl}
                        alt={post.caption || 'Run moment'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#71717A]">
                        <Camera size={22} />
                      </div>
                    )}

                    {(hasMultiple || isFollowerOnly) && (
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 pointer-events-none">
                        {isFollowerOnly && (
                          <span className="w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center">
                            <Lock size={10} strokeWidth={2} />
                          </span>
                        )}
                        {hasMultiple && (
                          <span className="w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center">
                            <Layers size={10} strokeWidth={2} />
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Selected Post Detail Modal */}
      {selectedPost &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4"
            onClick={() => setSelectedPostId(null)}
          >
            <div
              className="w-full max-w-md max-h-[90dvh] flex flex-col gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-semibold text-white">Your Post</span>
                <button
                  type="button"
                  onClick={() => setSelectedPostId(null)}
                  aria-label="Close post"
                  className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="overflow-y-auto no-scrollbar rounded-2xl">
                <PostCard
                  post={selectedPost}
                  currentUser={currentActorProfile}
                  onOpenComments={(p) => setActiveCommentPostId(p.id)}
                  onPostDeleted={() => {
                    setSelectedPostId(null);
                    showToast('Post deleted.');
                  }}
                  onNotify={showToast}
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      <CommentsSheet
        post={activeCommentPost}
        currentUser={currentActorProfile}
        onClose={() => setActiveCommentPostId(null)}
      />

      <CreatePostModal
        isOpen={isCreatePostOpen}
        onClose={() => setIsCreatePostOpen(false)}
        runs={runs}
        authorProfile={{
          uid,
          name: userName || 'Runner',
          photoUrl: userPhoto || auth.currentUser?.photoURL || '',
          country,
        }}
        onPosted={() => {
          showToast('Run post shared to your profile.');
        }}
      />

      {/* Activity Bell Sheet (Follow Requests + Follow Notifications) */}
      {isActivityOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setIsActivityOpen(false)}
          >
            <div
              className="w-full sm:max-w-md max-h-[85dvh] bg-[#141414] border-t sm:border border-[#262626] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626] shrink-0">
                <div className="flex items-center gap-2">
                  <Bell size={17} strokeWidth={1.8} className="text-white" />
                  <h2 className="font-display text-[16px] font-semibold text-white">
                    Notifications
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsActivityOpen(false)}
                  aria-label="Close notifications"
                  className="w-9 h-9 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#262626] pb-[max(1.25rem,var(--safe-bottom))]">
              {/* Pending Follow Requests (Private IDs) */}
              {incomingFollowRequests.length > 0 && (
                <div className="p-4 space-y-2.5 bg-[#0A0A0A]/60">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A1A1AA]">
                    Follow Requests ({incomingFollowRequests.length})
                  </p>
                  <div className="space-y-2">
                    {incomingFollowRequests.map((req) => {
                      const busy = requestActionId === req.requestId;
                      return (
                        <div
                          key={req.requestId}
                          className="flex items-center justify-between gap-3 rounded-xl bg-[#141414] border border-[#262626] p-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <RtAvatar src={req.fromUserPhotoUrl} alt={req.fromUserName} size={38} className="shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-semibold text-white truncate">
                                {req.fromUserName}
                              </p>
                              <p className="text-[11.5px] text-[#A1A1AA] truncate">
                                Wants to follow you · {formatRelativeTime(req.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              data-haptic="light"
                              onClick={() => handleRespondFollowRequest(req, 'decline')}
                              className="h-8 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[11.5px] font-medium text-[#A1A1AA] hover:text-white cursor-pointer disabled:opacity-50"
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              data-haptic="medium"
                              onClick={() => handleRespondFollowRequest(req, 'accept')}
                              className="h-8 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {busy ? '...' : 'Confirm'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Activity Feed (Public Followers + Accepted Requests) */}
              {followNotifications.length === 0 && incomingFollowRequests.length === 0 ? (
                <div className="py-14 px-6 text-center">
                  <Bell size={26} strokeWidth={1.5} className="mx-auto text-[#71717A] mb-2.5" />
                  <p className="text-[14.5px] font-semibold text-white">No follow notifications yet</p>
                  <p className="text-[12px] text-[#71717A] mt-1 max-w-xs mx-auto">
                    {isPrivateAccount
                      ? 'New follow requests and updates will appear here.'
                      : 'Everyone who follows your public profile will be listed here.'}
                  </p>
                </div>
              ) : (
                followNotifications.map((item) => {
                  const relation = resolveFollowRelationState({
                    viewerUid: uid,
                    targetUid: item.actorId,
                    followingIds,
                    outgoingRequestedIds,
                  });
                  const busy = followActionTargetId === item.actorId;
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <RtAvatar src={item.actorPhotoUrl} alt={item.actorName} size={38} className="shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[13px] text-white leading-snug">
                            <span className="font-semibold">{item.actorName}</span>{' '}
                            <span className="text-[#A1A1AA]">
                              {item.type === 'follow_accepted'
                                ? 'accepted your follow request.'
                                : 'started following you.'}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#71717A] mt-0.5">
                            {formatRelativeTime(item.createdAt)}
                          </p>
                        </div>
                      </div>

                      {item.type === 'started_following' && (
                        <button
                          type="button"
                          disabled={busy}
                          data-haptic="selection"
                          onClick={() =>
                            handleToggleFollowActor({
                              uid: item.actorId,
                              name: item.actorName,
                              photoUrl: item.actorPhotoUrl,
                            })
                          }
                          className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                            relation === 'following'
                              ? 'bg-[#1C1C1E] border border-[#262626] text-white'
                              : relation === 'requested'
                                ? 'bg-[#1C1C1E] border border-[#3F3F46] text-[#A1A1AA]'
                                : 'bg-[#2554C6] hover:bg-[#1E46A8] text-white'
                          }`}
                        >
                          {relation === 'following' ? (
                            <>
                              <Check size={12} />
                              <span>Following</span>
                            </>
                          ) : relation === 'requested' ? (
                            <>
                              <Clock size={12} />
                              <span>Requested</span>
                            </>
                          ) : (
                            <>
                              <UserPlus size={12} />
                              <span>Follow back</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Consolidated Settings Drawer (Telemetry + Athlete Details + Account Privacy + Haptics + Region + Reset + Log Out) */}
      {isSettingsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setIsSettingsOpen(false)}
          >
            <div
              className="w-full sm:max-w-md max-h-[88dvh] bg-[#0A0A0A] border-t sm:border border-[#262626] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 bg-[#141414] border-b border-[#262626] shrink-0">
                <div className="flex items-center gap-2">
                  <Settings size={17} strokeWidth={1.8} className="text-white" />
                  <h2 className="font-display text-[16px] font-semibold text-white">
                    Settings & Athlete Details
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  aria-label="Close settings"
                  className="w-9 h-9 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 pb-[calc(1.25rem+var(--safe-bottom))] space-y-5 no-scrollbar">
              {/* Career Performance Telemetry */}
              <section aria-label="Career performance telemetry" className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3.5">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#71717A]">
                  <span>Career Telemetry</span>
                  <span className="text-white font-dotted font-bold tabular-nums">
                    {stats.totalDistance.toFixed(1)} / {performanceLevel.nextTierKm} km
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#71717A]">
                      <Route size={10} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Total km</span>
                    </span>
                    <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                      {stats.totalDistance.toFixed(1)}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#71717A]">
                      <Footprints size={10} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Runs</span>
                    </span>
                    <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                      {stats.totalRuns}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#71717A]">
                      <Gauge size={10} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Avg /km</span>
                    </span>
                    <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                      {overallAvgPace}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-[#A1A1AA] font-medium">
                      {performanceLevel.badge} · {performanceLevel.title}
                    </span>
                    <span className="font-dotted font-bold text-white tabular-nums">
                      {performanceLevel.progressPercent}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500"
                      style={{
                        width: `${Math.max(stats.totalDistance > 0 ? 4 : 0, performanceLevel.progressPercent)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#262626] flex flex-wrap items-center justify-between gap-y-1 text-[11.5px] text-[#A1A1AA]">
                  <span>
                    Longest{' '}
                    <strong className="font-dotted text-[13px] text-white font-bold">
                      {stats.longestRun > 0 ? `${stats.longestRun.toFixed(1)} km` : '--'}
                    </strong>
                  </span>
                  <span>
                    Best{' '}
                    <strong className="font-dotted text-[13px] text-white font-bold">
                      {stats.fastestPaceSec > 0 ? `${formatPace(stats.fastestPaceSec)} /km` : '--'}
                    </strong>
                  </span>
                  <span>
                    Time{' '}
                    <strong className="font-dotted text-[13px] text-white font-bold">
                      {formatDuration(stats.totalDuration)}
                    </strong>
                  </span>
                </div>
              </section>

              {/* Athlete Details & Biometrics */}
              <section>
                <div className="flex items-center justify-between mb-2 px-1">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#71717A]">
                    Athlete Details
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      setIsEditProfileOpen(true);
                    }}
                    className="text-[12px] font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                  >
                    Update
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    setIsEditProfileOpen(true);
                  }}
                  className="w-full rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] px-3 py-3.5 grid grid-cols-4 divide-x divide-[#262626] text-center active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="px-1">
                    <div className="font-dotted text-[16px] font-bold text-white leading-none tabular-nums">
                      {age}<span className="font-sans text-[10.5px] font-medium text-[#71717A] ml-0.5">y</span>
                    </div>
                    <div className="text-[10px] text-[#71717A] mt-1">Age</div>
                  </div>
                  <div className="px-1">
                    <div className="font-dotted text-[16px] font-bold text-white leading-none tabular-nums">
                      {height}<span className="font-sans text-[10.5px] font-medium text-[#71717A] ml-0.5">cm</span>
                    </div>
                    <div className="text-[10px] text-[#71717A] mt-1">Height</div>
                  </div>
                  <div className="px-1">
                    <div className="font-dotted text-[16px] font-bold text-white leading-none tabular-nums">
                      {weight}<span className="font-sans text-[10.5px] font-medium text-[#71717A] ml-0.5">kg</span>
                    </div>
                    <div className="text-[10px] text-[#71717A] mt-1">Weight</div>
                  </div>
                  <div className="px-1">
                    <div className="font-dotted text-[16px] font-bold text-white leading-none tabular-nums">
                      {weeklyGoalKm}<span className="font-sans text-[10.5px] font-medium text-[#71717A] ml-0.5">km</span>
                    </div>
                    <div className="text-[10px] text-[#71717A] mt-1">Weekly</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    setIsEditProfileOpen(true);
                  }}
                  className="mt-2.5 w-full rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[10.5px] uppercase tracking-[0.12em] text-[#71717A] font-semibold">
                      Training Focus · {weeklyWorkoutsTarget} days/wk · <span className="capitalize">{fitnessExperience}</span>
                    </p>
                    <p className="text-[13px] font-medium text-white truncate mt-0.5">
                      {workoutCategories.map((id) => WORKOUT_GOAL_LABELS[id] || id).join(' · ')}
                    </p>
                  </div>
                  <ChevronRight size={15} strokeWidth={1.75} className="text-[#71717A] shrink-0" />
                </button>
              </section>

              {/* Preferences & Account */}
              <section>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#71717A] mb-2 px-1">
                  Account & Preferences
                </h3>

                <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden divide-y divide-[#262626]">
                  {/* Account Privacy */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[58px]">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-2.5 text-[14px] font-medium text-white">
                        {isPrivateAccount ? (
                          <Lock size={16} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
                        ) : (
                          <Globe size={16} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
                        )}
                        <span>Account Privacy</span>
                      </span>
                      <p className="text-[11.5px] text-[#71717A] mt-0.5 pl-[26px]">
                        {isPrivateAccount
                          ? 'Private · Approve follow requests'
                          : 'Public · Anyone can follow'}
                      </p>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label="Account privacy"
                      className="inline-flex items-center p-1 rounded-xl bg-[#0A0A0A] border border-[#262626] shrink-0"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!isPrivateAccount}
                        disabled={privacyBusy}
                        data-haptic="selection"
                        onClick={() => handleAccountPrivacyChange(false)}
                        className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          !isPrivateAccount
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        Public
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isPrivateAccount}
                        disabled={privacyBusy}
                        data-haptic="selection"
                        onClick={() => handleAccountPrivacyChange(true)}
                        className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isPrivateAccount
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        Private
                      </button>
                    </div>
                  </div>

                  {/* Haptic Feedback */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[54px]">
                    <span className="inline-flex items-center gap-2.5 text-[14px] font-medium text-white">
                      <Vibrate size={16} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Haptic Feedback</span>
                    </span>

                    <div
                      role="radiogroup"
                      aria-label="Haptic feedback"
                      className="inline-flex items-center p-1 rounded-xl bg-[#0A0A0A] border border-[#262626] shrink-0"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!hapticsOn}
                        data-haptic="none"
                        onClick={() => {
                          setHapticsEnabled(false);
                          setHapticsOn(false);
                        }}
                        className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          !hapticsOn
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        Off
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={hapticsOn}
                        onClick={() => {
                          setHapticsEnabled(true);
                          setHapticsOn(true);
                        }}
                        className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          hapticsOn
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        On
                      </button>
                    </div>
                  </div>

                  {/* Country / Region */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      setIsCountryPickerOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-[#1C1C1E] transition-colors cursor-pointer"
                  >
                    <span className="text-[14px] font-medium text-white">
                      Country / Region
                    </span>
                    <div className="flex items-center gap-2 text-[13px] text-[#A1A1AA] shrink-0">
                      <CountryFlag countryCode={country} size="xs" />
                      <span className="truncate max-w-[130px]">{getCountryName(country)}</span>
                      <ChevronRight size={15} strokeWidth={1.75} className="text-[#71717A]" />
                    </div>
                  </button>

                  {userEmail && (
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="text-[13px] text-[#71717A]">Signed in</span>
                      <span className="text-[12.5px] text-[#A1A1AA] truncate">{userEmail}</span>
                    </div>
                  )}

                  {/* PWA Install */}
                  <PWAInstallButton variant="settings" />

                  {/* Reset Activity */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      setIsResetModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-[#1C1C1E] transition-colors cursor-pointer"
                  >
                    <span className="text-[14px] font-medium text-[#D4D4D8]">
                      Reset Activity
                    </span>
                    <ChevronRight size={15} strokeWidth={1.75} className="text-[#71717A]" />
                  </button>

                  {/* Log Out */}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-[#1C1C1E] transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 text-[14px] font-medium text-[#D4D4D8]">
                      <LogOut size={15} strokeWidth={1.6} className="text-[#A1A1AA]" />
                      <span>Log Out</span>
                    </span>
                    <ChevronRight size={15} strokeWidth={1.75} className="text-[#71717A]" />
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>,
          document.body
        )}

      {isCountryPickerOpen && (
        <CountryPickerModal
          isOpen={isCountryPickerOpen}
          currentCountry={country}
          onClose={() => setIsCountryPickerOpen(false)}
          onSelect={handleCountrySelect}
        />
      )}

      {isEditProfileOpen && (
        <EditProfileModal
          isOpen={isEditProfileOpen}
          onClose={() => setIsEditProfileOpen(false)}
          currentName={userName}
          currentBio={userBio}
          currentPhotoUrl={userPhoto}
          currentCountry={country}
          currentAge={age}
          currentHeight={height}
          currentWeight={weight}
          currentGender={gender}
          currentWeeklyGoalKm={weeklyGoalKm}
          currentWorkoutCategories={workoutCategories}
          currentWeeklyWorkoutsTarget={weeklyWorkoutsTarget}
          currentFitnessExperience={fitnessExperience}
          onOpenCountryPicker={() => {
            setIsEditProfileOpen(false);
            setIsCountryPickerOpen(true);
          }}
          onProfileUpdated={handleProfileUpdated}
        />
      )}

      {isResetModalOpen && (
        <ResetActivityModal
          isOpen={isResetModalOpen}
          onClose={() => setIsResetModalOpen(false)}
          onResetComplete={handleActivityResetComplete}
        />
      )}

      <AppToast message={toastMsg} position="bottom" />
    </div>
  );
}
