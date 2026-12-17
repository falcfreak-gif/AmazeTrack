import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Trophy,
  Target,
  Flame,
  Calendar,
  Globe,
  RefreshCw,
  Edit3,
  Ban,
  AlertTriangle,
  CheckCircle2,
  UserPlus,
  LogOut,
  Loader2,
  Clock,
} from 'lucide-react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import {
  CHALLENGE_ACTIVITY_OPTIONS,
  CHALLENGE_METRIC_META,
  type ChallengeEntry,
  type ClubChallenge,
  type ClubMember,
  formatChallengeMetricValue,
  formatDateInTimezone,
  formatTimezoneShort,
  resolveChallengeStatus,
} from '@/src/types/club';
import {
  buildChallengeLeaderboard,
  cancelClubChallenge,
  joinOptInChallenge,
  leaveOptInChallenge,
  normalizeChallengeEntry,
  normalizeClubChallenge,
  syncUserChallengesInClub,
} from '@/src/services/clubChallengeService';

interface ClubChallengeDetailModalProps {
  challenge: ClubChallenge | null;
  isOpen: boolean;
  onClose: () => void;
  clubId: string;
  clubName: string;
  members: ClubMember[];
  currentUser: User | null;
  canManage: boolean;
  onEdit: (challenge: ClubChallenge) => void;
  onToast?: (msg: string) => void;
}

export function ClubChallengeDetailModal({
  challenge,
  isOpen,
  onClose,
  clubId,
  clubName,
  members,
  currentUser,
  canManage,
  onEdit,
  onToast,
}: ClubChallengeDetailModalProps) {
  const [liveChallenge, setLiveChallenge] = useState<ClubChallenge | null>(challenge);
  const [entries, setEntries] = useState<ChallengeEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [togglingJoin, setTogglingJoin] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setLiveChallenge(challenge);
  }, [challenge]);

  // Subscribe to live challenge document + entries
  useEffect(() => {
    if (!isOpen || !challenge?.id) return;
    setLoadingEntries(true);
    setErrorMsg('');

    const unsubChal = onSnapshot(
      doc(db, 'communities', clubId, 'challenges', challenge.id),
      (snap) => {
        if (snap.exists()) {
          setLiveChallenge(normalizeClubChallenge(snap.id, clubId, snap.data()));
        }
      },
      () => {}
    );

    const unsubEntries = onSnapshot(
      collection(db, 'communities', clubId, 'challenges', challenge.id, 'entries'),
      (snap) => {
        const list = snap.docs.map((d) => normalizeChallengeEntry(d.id, d.data()));
        setEntries(list);
        setLoadingEntries(false);
      },
      (err) => {
        console.warn('Challenge entries listener notice:', err);
        setLoadingEntries(false);
      }
    );

    return () => {
      unsubChal();
      unsubEntries();
    };
  }, [isOpen, clubId, challenge?.id]);

  // Auto-sync the current user's logged runs & trainings when opening an eligible challenge
  useEffect(() => {
    if (!isOpen || !liveChallenge || !currentUser || loadingEntries) return;
    const status = resolveChallengeStatus(liveChallenge);
    if (status === 'cancelled' || status === 'upcoming') return;

    const myEntry = entries.find((e) => e.userId === currentUser.uid);
    if (liveChallenge.participationMode === 'opt_in' && !myEntry?.optedIn) return;

    const map = new Map<string, ChallengeEntry | undefined>([[liveChallenge.id, myEntry]]);
    syncUserChallengesInClub(clubId, [liveChallenge], currentUser, map).catch(() => {});
  }, [isOpen, liveChallenge?.id, liveChallenge?.ruleVersion, currentUser?.uid, loadingEntries]);

  const activeChallenge = liveChallenge || challenge;

  const leaderboard = useMemo(() => {
    if (!activeChallenge) return [];
    return buildChallengeLeaderboard(activeChallenge, entries, members);
  }, [activeChallenge, entries, members]);

  if (!isOpen || !activeChallenge || typeof document === 'undefined') return null;

  const status = resolveChallengeStatus(activeChallenge);
  const myEntry = currentUser ? entries.find((e) => e.userId === currentUser.uid) : undefined;
  const isParticipant =
    activeChallenge.participationMode === 'auto_all_members' || Boolean(myEntry?.optedIn);
  const myRow = currentUser ? leaderboard.find((r) => r.userId === currentUser.uid) : undefined;
  const metricMeta = CHALLENGE_METRIC_META[activeChallenge.metric];

  const eligibleLabels = activeChallenge.eligibleActivityTypes
    .map((t) => CHALLENGE_ACTIVITY_OPTIONS.find((o) => o.id === t)?.shortLabel || t)
    .join(', ');

  const graceDeadlineMs = activeChallenge.endAt + (activeChallenge.lateSyncGraceHours || 48) * 3600000;
  const inLateSyncGrace = status === 'completed' && Date.now() <= graceDeadlineMs;

  const handleManualSync = async () => {
    if (!currentUser || syncing) return;
    setSyncing(true);
    setErrorMsg('');
    try {
      const map = new Map<string, ChallengeEntry | undefined>([[activeChallenge.id, myEntry]]);
      await syncUserChallengesInClub(clubId, [activeChallenge], currentUser, map);
      onToast?.('Synced your recorded activities for this challenge.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not sync activities right now.');
    } finally {
      setSyncing(false);
    }
  };

  const handleJoinChallenge = async () => {
    if (!currentUser || togglingJoin) return;
    setTogglingJoin(true);
    setErrorMsg('');
    try {
      await joinOptInChallenge(clubId, activeChallenge, currentUser);
      await syncUserChallengesInClub(
        clubId,
        [activeChallenge],
        currentUser,
        new Map([[activeChallenge.id, { ...(myEntry as any), optedIn: true }]])
      );
      onToast?.('Joined challenge and synced your eligible activities.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not join challenge.');
    } finally {
      setTogglingJoin(false);
    }
  };

  const handleLeaveChallenge = async () => {
    if (!currentUser || togglingJoin) return;
    setTogglingJoin(true);
    setErrorMsg('');
    try {
      await leaveOptInChallenge(clubId, activeChallenge.id, currentUser.uid);
      onToast?.('Left challenge.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not leave challenge.');
    } finally {
      setTogglingJoin(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!currentUser || cancelling) return;
    setCancelling(true);
    setErrorMsg('');
    try {
      await cancelClubChallenge(
        clubId,
        clubName,
        activeChallenge,
        cancelReason,
        currentUser,
        members.map((m) => m.userId)
      );
      setShowCancelConfirm(false);
      setCancelReason('');
      onToast?.('Challenge cancelled.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to cancel challenge.');
    } finally {
      setCancelling(false);
    }
  };

  const statusTextColor =
    status === 'active'
      ? 'text-[#60A5FA]'
      : status === 'completed'
      ? 'text-emerald-400'
      : status === 'cancelled'
      ? 'text-red-400'
      : 'text-[#A1A1AA]';

  const statusLabel =
    status === 'active'
      ? 'Active'
      : status === 'upcoming'
      ? 'Upcoming'
      : status === 'completed'
      ? 'Completed'
      : 'Cancelled';

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/80 flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-[#0F0F11] border-t sm:border border-[#262626] rounded-t-3xl sm:rounded-2xl text-white max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#222226] flex items-start justify-between gap-3 shrink-0 bg-[#141414]">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#A1A1AA] flex-wrap">
              <span className={`font-semibold ${statusTextColor}`}>{statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeChallenge.mode === 'target' ? 'Target Challenge' : 'Total Leaderboard'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeChallenge.participationMode === 'auto_all_members'
                  ? 'All Club Members'
                  : 'Opt-in'}
              </span>
            </div>
            <h3 className="text-[18px] font-semibold tracking-tight text-white leading-snug">
              {activeChallenge.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px]">
              {errorMsg}
            </div>
          )}

          {/* Rules Change or Cancellation Notice */}
          {status === 'cancelled' && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px] flex items-start gap-2.5">
              <Ban size={16} className="shrink-0 mt-0.5 text-red-400" />
              <div>
                <p className="font-semibold text-white">Challenge Cancelled</p>
                <p className="text-red-200/90 mt-0.5">
                  {activeChallenge.cancelReason || 'Cancelled by a club organizer.'}
                </p>
              </div>
            </div>
          )}

          {status !== 'cancelled' && activeChallenge.lastChangeNote && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100 text-[12.5px] flex items-start gap-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-semibold text-white">
                  Challenge Rules Updated (v{activeChallenge.ruleVersion})
                </p>
                <p className="text-amber-100/90 mt-0.5">{activeChallenge.lastChangeNote}</p>
              </div>
            </div>
          )}

          {/* Description & Rules Summary */}
          <div className="p-4 rounded-2xl bg-[#141414] border border-[#262626] space-y-3">
            {activeChallenge.description && (
              <p className="text-[13px] text-[#D4D4D8] leading-relaxed">
                {activeChallenge.description}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[12px]">
              <div className="flex items-start gap-2 text-[#D4D4D8]">
                <Calendar size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[#71717A] block text-[11px]">Challenge Window</span>
                  <span className="font-medium tabular-nums">
                    {formatDateInTimezone(activeChallenge.startAt, activeChallenge.timezone)} –{' '}
                    {formatDateInTimezone(activeChallenge.endAt, activeChallenge.timezone)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 text-[#D4D4D8]">
                <Globe size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[#71717A] block text-[11px]">Boundary Timezone</span>
                  <span className="font-medium">
                    {formatTimezoneShort(activeChallenge.timezone, activeChallenge.startAt)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 text-[#D4D4D8]">
                {activeChallenge.mode === 'target' ? (
                  <Target size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
                ) : (
                  <Flame size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="text-[#71717A] block text-[11px]">Goal & Metric</span>
                  <span className="font-medium">
                    {activeChallenge.mode === 'target' && activeChallenge.targetValue
                      ? `Reach ${formatChallengeMetricValue(activeChallenge.metric, activeChallenge.targetValue)}`
                      : `Highest ${metricMeta.label}`}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 text-[#D4D4D8]">
                <Clock size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[#71717A] block text-[11px]">Eligible Activities</span>
                  <span className="font-medium">{eligibleLabels}</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#71717A] pt-2 border-t border-[#202022]">
              Scored from your recorded app runs & training logs within the challenge dates. Each activity is counted once; edits or deletions recalculate automatically. Late-synced workouts recorded during the challenge window are accepted for {activeChallenge.lateSyncGraceHours}h after end.
            </p>
          </div>

          {/* User Progress Card */}
          {currentUser && status !== 'cancelled' && (
            <div className="p-4 rounded-2xl bg-[#141414] border border-[#262626] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-[#71717A] block">Your Standing</span>
                  {isParticipant && myRow ? (
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-[20px] font-bold tabular-nums text-white">
                        {formatChallengeMetricValue(activeChallenge.metric, myRow.score)}
                      </span>
                      <span className="text-[12px] text-[#A1A1AA] tabular-nums">
                        Rank #{myRow.rank}
                        {myRow.isTied ? ' (tied)' : ''} · {myRow.activityCount}{' '}
                        {myRow.activityCount === 1 ? 'activity' : 'activities'}
                      </span>
                    </div>
                  ) : (
                    <p className="text-[13px] font-medium text-[#D4D4D8] mt-0.5">
                      {activeChallenge.participationMode === 'opt_in'
                        ? 'Join this challenge to start tracking your score.'
                        : 'Waiting for your first eligible activity.'}
                    </p>
                  )}
                </div>

                {isParticipant && (status === 'active' || inLateSyncGrace) && (
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={syncing}
                    className="h-9 px-3 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#E4E4E7] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
                    <span>{syncing ? 'Syncing...' : 'Sync Logs'}</span>
                  </button>
                )}
              </div>

              {isParticipant &&
                myRow &&
                activeChallenge.mode === 'target' &&
                activeChallenge.targetValue && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums">
                      <span className={myRow.targetCompleted ? 'text-emerald-400 font-semibold flex items-center gap-1' : 'text-[#A1A1AA]'}>
                        {myRow.targetCompleted ? (
                          <>
                            <CheckCircle2 size={13} />
                            <span>Target Completed</span>
                          </>
                        ) : (
                          `${myRow.progressPct}% of target`
                        )}
                      </span>
                      <span className="text-[#71717A]">
                        Goal: {formatChallengeMetricValue(activeChallenge.metric, activeChallenge.targetValue)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#0A0A0A] border border-[#262626] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          myRow.targetCompleted ? 'bg-emerald-500' : 'bg-[#2554C6]'
                        }`}
                        style={{ width: `${myRow.progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

              {activeChallenge.participationMode === 'opt_in' && status !== 'completed' && (
                <div className="pt-1">
                  {isParticipant ? (
                    <button
                      type="button"
                      disabled={togglingJoin}
                      onClick={handleLeaveChallenge}
                      className="h-9 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {togglingJoin ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
                      <span>Leave Challenge</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={togglingJoin}
                      onClick={handleJoinChallenge}
                      className="w-full h-11 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {togglingJoin ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                      <span>Join Challenge</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Leaderboard */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[14px] font-semibold text-white flex items-center gap-1.5">
                <Trophy size={14} className="text-[#93C5FD]" />
                <span>Leaderboard ({leaderboard.length})</span>
              </h4>
              <span className="text-[11px] text-[#71717A]">
                Tie rule: shared rank (1, 1, 3), earliest time first
              </span>
            </div>

            {loadingEntries ? (
              <div className="py-10 flex items-center justify-center gap-2 text-[12.5px] text-[#71717A]">
                <Loader2 size={15} className="animate-spin text-white" />
                <span>Loading leaderboard...</span>
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#141414] border border-[#262626] text-center text-[12.5px] text-[#A1A1AA]">
                No participants have joined this challenge yet.
              </div>
            ) : (
              <div className="rounded-2xl bg-[#141414] border border-[#262626] divide-y divide-[#202022] overflow-hidden">
                {leaderboard.map((row) => {
                  const isMe = currentUser?.uid === row.userId;
                  return (
                    <div
                      key={row.userId}
                      className={`px-3.5 py-3 flex items-center gap-3 ${
                        isMe ? 'bg-[#2554C6]/10' : ''
                      }`}
                    >
                      <div
                        className={`w-8 text-center font-mono text-[13px] font-bold tabular-nums shrink-0 ${
                          row.rank === 1
                            ? 'text-amber-300'
                            : row.rank === 2
                            ? 'text-[#E4E4E7]'
                            : row.rank === 3
                            ? 'text-amber-600'
                            : 'text-[#71717A]'
                        }`}
                      >
                        #{row.rank}
                      </div>

                      <RtAvatar src={row.userPhotoUrl} size={34} />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-semibold text-white truncate">
                            {row.userName}
                          </span>
                          {isMe && (
                            <span className="text-[10.5px] font-medium text-[#93C5FD]">(You)</span>
                          )}
                          {row.targetCompleted && (
                            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#71717A] tabular-nums truncate">
                          {[
                            `${row.activityCount} ${row.activityCount === 1 ? 'activity' : 'activities'}`,
                            activeChallenge.mode === 'target' ? `${row.progressPct}%` : null,
                            row.lateSyncCount > 0 ? `${row.lateSyncCount} late sync` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[13.5px] font-semibold text-white font-mono tabular-nums">
                          {formatChallengeMetricValue(activeChallenge.metric, row.score)}
                        </p>
                        {row.isTied && (
                          <p className="text-[10px] text-[#71717A]">Tied</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cancel Confirmation Box */}
          {showCancelConfirm && (
            <div className="p-4 rounded-2xl bg-[#141414] border border-red-500/40 space-y-3">
              <h4 className="text-[14px] font-semibold text-white">Cancel this Challenge?</h4>
              <p className="text-[12px] text-[#A1A1AA]">
                Participants will be notified and scoring will stop immediately.
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                maxLength={200}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setShowCancelConfirm(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[12.5px] font-medium text-white cursor-pointer"
                >
                  Keep Active
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Organizer Footer */}
        {canManage && status !== 'cancelled' && (
          <div className="px-5 py-3.5 border-t border-[#222226] bg-[#141414] flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(activeChallenge);
              }}
              className="flex-1 h-11 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Edit3 size={14} />
              <span>Edit Rules</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCancelConfirm(true)}
              className="h-11 px-4 rounded-xl bg-[#1C1C1E] hover:bg-red-500/15 border border-[#2E2E32] hover:border-red-500/40 text-[#A1A1AA] hover:text-red-300 text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Ban size={14} />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
