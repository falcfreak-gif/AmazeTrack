import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Trophy, Target, Flame, Calendar, Globe, Loader2, Check } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CHALLENGE_ACTIVITY_OPTIONS,
  CHALLENGE_METRIC_META,
  type ChallengeActivityType,
  type ChallengeMetric,
  type ChallengeMode,
  type ChallengeParticipationMode,
  type ClubChallenge,
  getAvailableTimezones,
  getLocalTimezone,
} from '@/src/types/club';
import {
  createClubChallenge,
  updateClubChallenge,
} from '@/src/services/clubChallengeService';

interface ClubChallengeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  clubId: string;
  clubName: string;
  currentUser: User | null;
  editingChallenge?: ClubChallenge | null;
  memberUserIds?: string[];
  onSaved?: (msg: string) => void;
}

function getDefaultDateStr(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ClubChallengeFormModal({
  isOpen,
  onClose,
  clubId,
  clubName,
  currentUser,
  editingChallenge = null,
  memberUserIds = [],
  onSaved,
}: ClubChallengeFormModalProps) {
  const isEditing = Boolean(editingChallenge);
  const timezones = getAvailableTimezones();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<ChallengeMode>('target');
  const [metric, setMetric] = useState<ChallengeMetric>('distance_km');
  const [targetValue, setTargetValue] = useState('50');
  const [eligibleTypes, setEligibleTypes] = useState<ChallengeActivityType[]>(['run']);
  const [participationMode, setParticipationMode] =
    useState<ChallengeParticipationMode>('auto_all_members');
  const [startDateStr, setStartDateStr] = useState(() => getDefaultDateStr(0));
  const [endDateStr, setEndDateStr] = useState(() => getDefaultDateStr(14));
  const [timezone, setTimezone] = useState(() => getLocalTimezone());
  const [changeNote, setChangeNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setChangeNote('');
    if (editingChallenge) {
      setTitle(editingChallenge.title);
      setDescription(editingChallenge.description || '');
      setMode(editingChallenge.mode);
      setMetric(editingChallenge.metric);
      setTargetValue(editingChallenge.targetValue ? String(editingChallenge.targetValue) : '50');
      setEligibleTypes(editingChallenge.eligibleActivityTypes || ['run']);
      setParticipationMode(editingChallenge.participationMode || 'auto_all_members');
      setStartDateStr(editingChallenge.startDateStr);
      setEndDateStr(editingChallenge.endDateStr);
      setTimezone(editingChallenge.timezone || getLocalTimezone());
    } else {
      setTitle('');
      setDescription('');
      setMode('target');
      setMetric('distance_km');
      setTargetValue('50');
      setEligibleTypes(['run']);
      setParticipationMode('auto_all_members');
      setStartDateStr(getDefaultDateStr(0));
      setEndDateStr(getDefaultDateStr(14));
      setTimezone(getLocalTimezone());
    }
  }, [isOpen, editingChallenge]);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleActivityType = (t: ChallengeActivityType) => {
    setEligibleTypes((prev) =>
      prev.includes(t) ? prev.filter((item) => item !== t) : [...prev, t]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setError('Sign in to manage club challenges.');
      return;
    }
    if (title.trim().length < 3) {
      setError('Challenge title must be at least 3 characters.');
      return;
    }
    if (eligibleTypes.length === 0) {
      setError('Select at least one eligible activity type.');
      return;
    }
    const parsedTarget = mode === 'target' ? Number(targetValue) : null;
    if (mode === 'target' && (!parsedTarget || !Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setError('Enter a valid positive target value.');
      return;
    }
    if ((metric === 'distance_km' || metric === 'elevation_m') && !eligibleTypes.includes('run')) {
      setError('Distance and Elevation metrics require Runs (GPS) to be selected.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        eligibleActivityTypes: eligibleTypes,
        mode,
        metric,
        targetValue: parsedTarget,
        participationMode,
        startDateStr,
        endDateStr,
        timezone,
      };

      if (isEditing && editingChallenge) {
        await updateClubChallenge(
          clubId,
          clubName,
          editingChallenge,
          payload,
          changeNote,
          currentUser,
          memberUserIds
        );
        onSaved?.('Challenge updated and participants notified.');
      } else {
        await createClubChallenge(clubId, payload, currentUser);
        onSaved?.('Club challenge created.');
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save challenge.');
    } finally {
      setSaving(false);
    }
  };

  const metricMeta = CHALLENGE_METRIC_META[metric];

  return createPortal(
    <div
      onClick={() => !saving && onClose()}
      className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#141414] border border-[#262626] rounded-2xl text-white max-h-[88dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#93C5FD]">
              <Trophy size={17} strokeWidth={1.8} />
            </div>
            <div>
              <h3 className="text-[16px] font-semibold leading-tight">
                {isEditing ? 'Edit Club Challenge' : 'New Club Challenge'}
              </h3>
              <p className="text-[11.5px] text-[#71717A]">{clubName}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Challenge Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., May 100K Club Push"
              maxLength={120}
              required
              className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain the goal, motivation, and any club guidelines..."
              maxLength={600}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white resize-none"
            />
          </div>

          {/* Goal Mode */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Challenge Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('target')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'target'
                    ? 'bg-[#2554C6]/15 border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:border-[#3F3F46]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <Target size={14} className={mode === 'target' ? 'text-[#93C5FD]' : 'text-[#71717A]'} />
                  <span>Target Goal</span>
                </div>
                <p className="text-[11px] text-[#A1A1AA] mt-1 leading-snug">
                  Work toward a milestone (e.g., 50 km or 12 workouts).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('total')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'total'
                    ? 'bg-[#2554C6]/15 border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:border-[#3F3F46]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <Flame size={14} className={mode === 'total' ? 'text-[#93C5FD]' : 'text-[#71717A]'} />
                  <span>Compete on Total</span>
                </div>
                <p className="text-[11px] text-[#A1A1AA] mt-1 leading-snug">
                  Leaderboard race for the highest cumulative score.
                </p>
              </button>
            </div>
          </div>

          {/* Scoring Metric + Target */}
          <div className={mode === 'target' ? 'grid grid-cols-2 gap-3' : ''}>
            <div>
              <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                Scoring Metric
              </label>
              <select
                value={metric}
                onChange={(e) => {
                  const nextMetric = e.target.value as ChallengeMetric;
                  setMetric(nextMetric);
                  if (
                    (nextMetric === 'distance_km' || nextMetric === 'elevation_m') &&
                    !eligibleTypes.includes('run')
                  ) {
                    setEligibleTypes((prev) => ['run', ...prev]);
                  }
                }}
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white"
              >
                <option value="distance_km" className="bg-[#141414]">Distance (km)</option>
                <option value="duration_min" className="bg-[#141414]">Duration (minutes)</option>
                <option value="elevation_m" className="bg-[#141414]">Elevation Gain (m)</option>
                <option value="activity_count" className="bg-[#141414]">Activity Count</option>
              </select>
            </div>

            {mode === 'target' && (
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Target ({metricMeta.shortUnit})
                </label>
                <input
                  type="number"
                  min={1}
                  step={metric === 'distance_km' ? '0.5' : '1'}
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13.5px] text-white tabular-nums focus:outline-none focus:border-white"
                />
              </div>
            )}
          </div>

          {/* Eligible Activity Types */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Eligible Activity Types
            </label>
            <div className="flex flex-wrap gap-2">
              {CHALLENGE_ACTIVITY_OPTIONS.map((opt) => {
                const selected = eligibleTypes.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleActivityType(opt.id)}
                    className={`h-9 px-3 rounded-xl border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#2554C6] border-[#2554C6] text-white'
                        : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {selected && <Check size={12} strokeWidth={2.5} />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {(metric === 'distance_km' || metric === 'elevation_m') && (
              <p className="text-[11px] text-[#71717A] mt-1.5">
                Distance and Elevation are calculated from recorded GPS Runs.
              </p>
            )}
          </div>

          {/* Date Range + Consistent Timezone */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                <Calendar size={12} />
                <span>Start Date</span>
              </label>
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                <Calendar size={12} />
                <span>End Date</span>
              </label>
              <input
                type="date"
                value={endDateStr}
                min={startDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              <Globe size={12} />
              <span>Challenge Timezone (applies to start/end cutoffs)</span>
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white"
            >
              {timezones.map((tz) => (
                <option key={tz} value={tz} className="bg-[#141414]">
                  {tz}
                </option>
              ))}
            </select>
          </div>

          {/* Participation Setting */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Participation Setting
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setParticipationMode('auto_all_members')}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                  participationMode === 'auto_all_members'
                    ? 'bg-[#1C1C1E] border-white text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                }`}
              >
                <span className="text-[12.5px] font-semibold block">Auto-include Members</span>
                <span className="text-[11px] text-[#71717A] block mt-0.5">
                  All club members participate automatically.
                </span>
              </button>
              <button
                type="button"
                onClick={() => setParticipationMode('opt_in')}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                  participationMode === 'opt_in'
                    ? 'bg-[#1C1C1E] border-white text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                }`}
              >
                <span className="text-[12.5px] font-semibold block">Opt-in Required</span>
                <span className="text-[11px] text-[#71717A] block mt-0.5">
                  Members must tap Join to enter the leaderboard.
                </span>
              </button>
            </div>
          </div>

          {isEditing && (
            <div>
              <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                Change Note for Participants <span className="text-[#71717A] font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="e.g., Extended deadline by 3 days"
                maxLength={250}
                className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
              />
            </div>
          )}

          <div className="pt-3 border-t border-[#262626] flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 h-11 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-11 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{isEditing ? 'Save Changes' : 'Create Challenge'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
