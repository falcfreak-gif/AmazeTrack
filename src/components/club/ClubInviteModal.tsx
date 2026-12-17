import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, UserPlus, Check, Loader2, Trash2 } from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import type { ClubInvite, ClubItem } from '@/src/types/club';
import { revokeClubInvite, sendClubInvite } from '@/src/services/clubService';

interface ClubInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ClubItem;
  currentUser: User | null;
  memberIds: Set<string>;
  pendingInvites: ClubInvite[];
  onToast?: (msg: string) => void;
}

interface CandidateUser {
  uid: string;
  name: string;
  photoUrl?: string;
  runningLevel?: string;
}

export function ClubInviteModal({
  isOpen,
  onClose,
  club,
  currentUser,
  memberIds,
  pendingInvites,
  onToast,
}: ClubInviteModalProps) {
  const [users, setUsers] = useState<CandidateUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [revokingUid, setRevokingUid] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    setLoading(true);
    setError('');

    getDocs(query(collection(db, 'users'), limit(120)))
      .then((snap) => {
        const list: CandidateUser[] = [];
        snap.forEach((d) => {
          const dt = d.data() as any;
          if (
            d.id === currentUser.uid ||
            dt?.isGuest === true ||
            dt?.isAnonymous === true ||
            dt?.isBot === true ||
            dt?.isSample === true ||
            d.id === 'coach_sarah_run8'
          ) {
            return;
          }
          const name = (dt?.name || '').trim();
          if (!name || name.toLowerCase().startsWith('guest')) return;
          list.push({
            uid: d.id,
            name,
            photoUrl: dt?.photoUrl || '',
            runningLevel: dt?.runningLevel || '',
          });
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setUsers(list);
      })
      .catch(() => {
        setError('Could not load athletes list.');
      })
      .finally(() => setLoading(false));
  }, [isOpen, currentUser]);

  const pendingInviteIds = useMemo(
    () => new Set(pendingInvites.filter((i) => i.status === 'pending').map((i) => i.invitedUserId)),
    [pendingInvites]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (memberIds.has(u.uid)) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q);
    });
  }, [users, memberIds, search]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleInvite = async (u: CandidateUser) => {
    if (!currentUser || sendingUid) return;
    setSendingUid(u.uid);
    setError('');
    try {
      await sendClubInvite(club, u, currentUser);
      onToast?.(`Invitation sent to ${u.name}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to send invitation.');
    } finally {
      setSendingUid(null);
    }
  };

  const handleRevoke = async (targetUid: string, targetName?: string) => {
    if (revokingUid) return;
    setRevokingUid(targetUid);
    setError('');
    try {
      await revokeClubInvite(club.id, targetUid);
      onToast?.(`Invitation revoked for ${targetName || 'user'}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not revoke invitation.');
    } finally {
      setRevokingUid(null);
    }
  };

  const activePending = pendingInvites.filter((i) => i.status === 'pending');

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-2xl text-white max-h-[85dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-[16px] font-semibold">Invite Athletes</h3>
            <p className="text-[11.5px] text-[#71717A]">{club.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-4 border-b border-[#222226] shrink-0">
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search athletes by name..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
            />
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A]" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12px]">
              {error}
            </div>
          )}

          {activePending.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11.5px] font-medium text-[#A1A1AA]">
                Pending Invitations ({activePending.length})
              </p>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] divide-y divide-[#1E1E22]">
                {activePending.map((inv) => (
                  <div key={inv.invitedUserId} className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RtAvatar src={inv.invitedUserPhotoUrl} size={32} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-white truncate">
                          {inv.invitedUserName || 'Athlete'}
                        </p>
                        <p className="text-[11px] text-[#71717A]">Invited by {inv.invitedByName}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={revokingUid === inv.invitedUserId}
                      onClick={() => handleRevoke(inv.invitedUserId, inv.invitedUserName)}
                      className="h-8 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-red-500/15 border border-[#2E2E32] text-[#A1A1AA] hover:text-red-300 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Trash2 size={12} />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[11.5px] font-medium text-[#A1A1AA]">Athletes</p>
            {loading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-[12.5px] text-[#71717A]">
                <Loader2 size={15} className="animate-spin text-white" />
                <span>Loading athletes...</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-[#71717A]">
                {search ? `No athletes match "${search}".` : 'All available athletes are already members.'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredUsers.map((u) => {
                  const alreadyInvited = pendingInviteIds.has(u.uid);
                  return (
                    <div
                      key={u.uid}
                      className="p-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RtAvatar src={u.photoUrl} size={36} />
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-white truncate">{u.name}</p>
                          {u.runningLevel && (
                            <p className="text-[11px] text-[#71717A] truncate">{u.runningLevel}</p>
                          )}
                        </div>
                      </div>

                      {alreadyInvited ? (
                        <span className="h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#A1A1AA] text-[12px] font-medium inline-flex items-center gap-1 shrink-0">
                          <Check size={13} />
                          <span>Invited</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={sendingUid === u.uid}
                          onClick={() => handleInvite(u)}
                          className="h-9 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          {sendingUid === u.uid ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <UserPlus size={13} />
                          )}
                          <span>Invite</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
