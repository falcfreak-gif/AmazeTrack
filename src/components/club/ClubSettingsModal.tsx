import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { ClubItem } from '@/src/types/club';
import { updateClubSettings } from '@/src/services/clubService';
import { cn } from '@/src/lib/utils';

type NotificationPref = 'all' | 'announcements' | 'off';
type HomeFeedPref = 'all' | 'admin_only';

interface ClubUserPrefs {
  notifications: NotificationPref;
  homeFeed: HomeFeedPref;
}

interface ClubSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ClubItem;
  userId?: string | null;
  isOwner: boolean;
  onToast?: (msg: string) => void;
  onReportClub: () => void;
}

function loadPrefs(userId: string | null | undefined, clubId: string): ClubUserPrefs {
  const defaults: ClubUserPrefs = { notifications: 'all', homeFeed: 'all' };
  if (typeof window === 'undefined' || !userId) return defaults;
  try {
    const raw = window.localStorage.getItem(`amazetrack_club_prefs_${userId}_${clubId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      notifications:
        parsed.notifications === 'announcements' || parsed.notifications === 'off'
          ? parsed.notifications
          : 'all',
      homeFeed: parsed.homeFeed === 'admin_only' ? 'admin_only' : 'all',
    };
  } catch {
    return defaults;
  }
}

function savePrefs(userId: string | null | undefined, clubId: string, prefs: ClubUserPrefs) {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`amazetrack_club_prefs_${userId}_${clubId}`, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

function ToggleSwitch({
  checked,
  disabled,
  onToggle,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        'relative w-[52px] h-[30px] rounded-full transition-colors shrink-0 flex items-center px-0.5',
        checked ? 'bg-[#2554C6]' : 'bg-[#2C2C2E] border border-[#52525B]',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      )}
    >
      <span
        className={cn(
          'w-6 h-6 rounded-full bg-white transition-transform duration-200 shadow-sm',
          checked ? 'translate-x-[22px]' : 'translate-x-0 bg-[#A1A1AA]'
        )}
      />
    </button>
  );
}

export function ClubSettingsModal({
  isOpen,
  onClose,
  club,
  userId,
  isOwner,
  onToast,
  onReportClub,
}: ClubSettingsModalProps) {
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<ClubUserPrefs>(() => loadPrefs(userId, club.id));
  const [showStandards, setShowStandards] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPrefs(loadPrefs(userId, club.id));
      setShowStandards(false);
    }
  }, [isOpen, userId, club.id]);

  if (!isOpen || typeof document === 'undefined') return null;

  const showActivityFeed = club.showActivityFeed !== false;
  const showLeaderboardStats = club.showLeaderboardStats !== false;
  const isInviteOrApproval = club.privacy !== 'public';
  const onlyAdminsCanPost = Boolean(club.onlyAdminsCanPost);

  const handleToggleClubSetting = async (
    key: 'showActivityFeed' | 'showLeaderboardStats' | 'inviteOnly' | 'onlyAdminsCanPost'
  ) => {
    if (!isOwner || savingKey) return;
    setSavingKey(key);
    try {
      if (key === 'showActivityFeed') {
        await updateClubSettings(club.id, { showActivityFeed: !showActivityFeed });
        onToast?.(!showActivityFeed ? 'Activity feed enabled' : 'Activity feed hidden');
      } else if (key === 'showLeaderboardStats') {
        await updateClubSettings(club.id, { showLeaderboardStats: !showLeaderboardStats });
        onToast?.(
          !showLeaderboardStats
            ? 'Weekly leaderboard & stats enabled'
            : 'Weekly leaderboard & stats hidden'
        );
      } else if (key === 'inviteOnly') {
        const nextPrivacy = isInviteOrApproval ? 'public' : 'private';
        await updateClubSettings(club.id, { privacy: nextPrivacy });
        onToast?.(
          nextPrivacy === 'private'
            ? 'Club now requires approval to join'
            : 'Club is now Public'
        );
      } else if (key === 'onlyAdminsCanPost') {
        await updateClubSettings(club.id, { onlyAdminsCanPost: !onlyAdminsCanPost });
        onToast?.(
          !onlyAdminsCanPost
            ? 'Only owners & admins can post in club chat'
            : 'All club members can post in club chat'
        );
      }
    } catch (err: any) {
      onToast?.(err?.message || 'Unable to update club setting.');
    } finally {
      setSavingKey(null);
    }
  };

  const updateUserPref = (partial: Partial<ClubUserPrefs>) => {
    const next = { ...prefs, ...partial };
    setPrefs(next);
    savePrefs(userId, club.id, next);
    onToast?.('Club preference updated');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[115] bg-black/85 sm:backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-[92dvh] sm:max-w-[460px] bg-[#0B0B0C] sm:rounded-3xl sm:border sm:border-[#242426] text-white flex flex-col overflow-hidden"
      >
        {/* Top Bar: <- Club Settings */}
        <header className="px-4 pt-[max(0.85rem,var(--safe-top))] pb-3 flex items-center justify-between gap-3 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                if (showStandards) setShowStandards(false);
                else onClose();
              }}
              aria-label="Back"
              className="w-10 h-10 -ml-1.5 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft size={21} strokeWidth={2} />
            </button>
            <h1 className="text-[19px] font-bold tracking-tight text-white">
              {showStandards ? 'Community Standards' : 'Club Settings'}
            </h1>
          </div>
          {savingKey && <Loader2 size={16} className="animate-spin text-[#93C5FD]" />}
        </header>

        {/* Scrollable Settings Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 divide-y divide-white/[0.08] no-scrollbar">
          {showStandards ? (
            <div className="space-y-4 text-[14px] text-[#D4D4D8] leading-relaxed">
              <h2 className="text-[20px] font-bold text-white">
                AmazeTrack Community Standards
              </h2>
              <p>
                Every club on AmazeTrack must maintain a safe, accurate, and supportive environment for athletes of all levels.
              </p>
              <ul className="space-y-2.5 list-disc pl-5 text-[#B4B4BC]">
                <li>No harassment, hate speech, or spam in club chat or event listings.</li>
                <li>GPS routes remain private by default; only sanitized summary activity stats appear in club feeds.</li>
                <li>Weekly stats count only verified completed runs and training logs matching the club sport.</li>
              </ul>
            </div>
          ) : (
            <>
              {/* Activity Feed & Weekly Stats Toggles */}
              <section className="pb-5 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-medium text-white">Show activity feed</p>
                  </div>
                  <ToggleSwitch
                    checked={showActivityFeed}
                    disabled={!isOwner || savingKey !== null}
                    onToggle={() => handleToggleClubSetting('showActivityFeed')}
                    ariaLabel="Show activity feed"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-medium text-white">
                      Show leaderboard and weekly stats
                    </p>
                    <p className="text-[13px] text-[#8E8E93] mt-0.5">
                      Include club leaderboard and enable stats tracking
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={showLeaderboardStats}
                    disabled={!isOwner || savingKey !== null}
                    onToggle={() => handleToggleClubSetting('showLeaderboardStats')}
                    ariaLabel="Show leaderboard and weekly stats"
                  />
                </div>
              </section>

              {/* Permissions Section */}
              <section className="py-5 space-y-5">
                <h2 className="text-[13px] font-semibold text-[#A1A1AA]">Permissions</h2>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-medium text-white">Club is invite-only</p>
                    <p className="text-[13px] text-[#8E8E93] mt-0.5">
                      New members require approval to join
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={isInviteOrApproval}
                    disabled={!isOwner || savingKey !== null}
                    onToggle={() => handleToggleClubSetting('inviteOnly')}
                    ariaLabel="Club is invite-only"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-medium text-white">Only admins can post</p>
                    <p className="text-[13px] text-[#8E8E93] mt-0.5">
                      Members can&apos;t post
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={onlyAdminsCanPost}
                    disabled={!isOwner || savingKey !== null}
                    onToggle={() => handleToggleClubSetting('onlyAdminsCanPost')}
                    ariaLabel="Only admins can post"
                  />
                </div>
              </section>

              {/* Notifications Section */}
              <section className="py-5 space-y-4">
                <h2 className="text-[13px] font-semibold text-[#A1A1AA]">Notifications</h2>

                {(
                  [
                    {
                      id: 'all',
                      title: 'All Posts',
                      desc: 'Notify me for all posts in this club',
                    },
                    {
                      id: 'announcements',
                      title: 'Announcements',
                      desc: 'Only notify me of posts by club admins',
                    },
                    {
                      id: 'off',
                      title: 'Off',
                      desc: "Don't notify me of any posts",
                    },
                  ] as const
                ).map((item) => {
                  const selected = prefs.notifications === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateUserPref({ notifications: item.id })}
                      className="w-full py-1.5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[15.5px] font-medium text-white">{item.title}</p>
                        <p className="text-[13px] text-[#8E8E93] mt-0.5">{item.desc}</p>
                      </div>
                      <span
                        className={cn(
                          'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                          selected ? 'border-[#2554C6]' : 'border-white/70'
                        )}
                      >
                        {selected && <span className="w-3 h-3 rounded-full bg-[#2554C6]" />}
                      </span>
                    </button>
                  );
                })}
              </section>

              {/* Posts in Home Feed Section */}
              <section className="py-5 space-y-4">
                <h2 className="text-[13px] font-semibold text-[#A1A1AA]">Posts in Home Feed</h2>

                {(
                  [
                    {
                      id: 'all',
                      title: 'All Posts',
                      desc: 'Show all posts in this club in my feed',
                    },
                    {
                      id: 'admin_only',
                      title: 'Admin Posts',
                      desc: 'Show only posts made by club admins in my feed',
                    },
                  ] as const
                ).map((item) => {
                  const selected = prefs.homeFeed === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateUserPref({ homeFeed: item.id })}
                      className="w-full py-1.5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[15.5px] font-medium text-white">{item.title}</p>
                        <p className="text-[13px] text-[#8E8E93] mt-0.5">{item.desc}</p>
                      </div>
                      <span
                        className={cn(
                          'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                          selected ? 'border-[#2554C6]' : 'border-white/70'
                        )}
                      >
                        {selected && <span className="w-3 h-3 rounded-full bg-[#2554C6]" />}
                      </span>
                    </button>
                  );
                })}
              </section>

              {/* Community Standards & Report */}
              <section className="py-5 space-y-2 pb-10">
                <h2 className="text-[13px] font-semibold text-[#A1A1AA] mb-2">
                  Community Standards
                </h2>

                <button
                  type="button"
                  onClick={() => setShowStandards(true)}
                  className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                >
                  <span className="text-[15px] text-white">
                    AmazeTrack&apos;s community standards
                  </span>
                  <ChevronRight size={18} className="text-[#8E8E93]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReportClub();
                  }}
                  className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                >
                  <span className="text-[15px] text-white">Report Club</span>
                  <ChevronRight size={18} className="text-[#8E8E93]" />
                </button>
              </section>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
