import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, Clock, Globe, MapPin, Video, Users, Loader2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  type ClubEvent,
  type ClubEventLocationType,
  type WaitlistWindowHours,
  getAvailableTimezones,
  getLocalTimezone,
} from '@/src/types/club';
import { createClubEvent, updateClubEvent } from '@/src/services/clubEventService';

interface ClubEventFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  clubId: string;
  clubName: string;
  currentUser: User | null;
  editingEvent?: ClubEvent | null;
  onSaved?: (msg: string) => void;
}

function getDefaultDateStr(offsetDays = 1): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ClubEventFormModal({
  isOpen,
  onClose,
  clubId,
  clubName,
  currentUser,
  editingEvent = null,
  onSaved,
}: ClubEventFormModalProps) {
  const isEditing = Boolean(editingEvent);
  const timezones = getAvailableTimezones();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDateStr, setStartDateStr] = useState(() => getDefaultDateStr(1));
  const [startTimeStr, setStartTimeStr] = useState('07:00');
  const [endDateStr, setEndDateStr] = useState(() => getDefaultDateStr(1));
  const [endTimeStr, setEndTimeStr] = useState('08:30');
  const [timezone, setTimezone] = useState(() => getLocalTimezone());
  const [locationType, setLocationType] = useState<ClubEventLocationType>('in_person');
  const [location, setLocation] = useState('');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [virtualMeetingUrl, setVirtualMeetingUrl] = useState('');
  const [virtualMeetingDetails, setVirtualMeetingDetails] = useState('');
  const [capacityInput, setCapacityInput] = useState('');
  const [waitlistWindowHours, setWaitlistWindowHours] = useState<WaitlistWindowHours>(24);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingEvent) {
      setTitle(editingEvent.title);
      setDescription(editingEvent.description || '');
      setStartDateStr(editingEvent.startDateStr);
      setStartTimeStr(editingEvent.startTimeStr);
      setEndDateStr(editingEvent.endDateStr);
      setEndTimeStr(editingEvent.endTimeStr);
      setTimezone(editingEvent.timezone || getLocalTimezone());
      setLocationType(editingEvent.locationType);
      setLocation(editingEvent.location || '');
      setMeetingPoint(editingEvent.meetingPoint || '');
      setVirtualMeetingUrl(editingEvent.virtualMeetingUrl || '');
      setVirtualMeetingDetails(editingEvent.virtualMeetingDetails || '');
      setCapacityInput(editingEvent.capacity ? String(editingEvent.capacity) : '');
      setWaitlistWindowHours(editingEvent.waitlistWindowHours || 24);
    } else {
      const defDate = getDefaultDateStr(1);
      setTitle('');
      setDescription('');
      setStartDateStr(defDate);
      setStartTimeStr('07:00');
      setEndDateStr(defDate);
      setEndTimeStr('08:30');
      setTimezone(getLocalTimezone());
      setLocationType('in_person');
      setLocation('');
      setMeetingPoint('');
      setVirtualMeetingUrl('');
      setVirtualMeetingDetails('');
      setCapacityInput('');
      setWaitlistWindowHours(24);
    }
  }, [isOpen, editingEvent]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setError('Sign in to manage club events.');
      return;
    }
    if (title.trim().length < 3) {
      setError('Event title must be at least 3 characters.');
      return;
    }
    if (locationType === 'in_person' && !location.trim()) {
      setError('Enter the event location.');
      return;
    }
    if (locationType === 'virtual' && !virtualMeetingUrl.trim() && !virtualMeetingDetails.trim()) {
      setError('Provide a virtual meeting link or join instructions.');
      return;
    }

    const parsedCap = capacityInput.trim() === '' ? null : Math.floor(Number(capacityInput));
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 1)) {
      setError('Capacity must be a positive whole number or left blank for unlimited.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const input = {
        title: title.trim(),
        description: description.trim(),
        startDateStr,
        startTimeStr,
        endDateStr,
        endTimeStr,
        timezone,
        locationType,
        location: location.trim(),
        meetingPoint: meetingPoint.trim(),
        virtualMeetingUrl: virtualMeetingUrl.trim(),
        virtualMeetingDetails: virtualMeetingDetails.trim(),
        capacity: parsedCap,
        waitlistWindowHours,
      };

      if (isEditing && editingEvent) {
        await updateClubEvent(clubId, clubName, editingEvent, input, currentUser);
        onSaved?.('Club event updated.');
      } else {
        await createClubEvent(clubId, clubName, input, currentUser);
        onSaved?.('Club event created.');
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save club event.');
    } finally {
      setSaving(false);
    }
  };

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
              <Calendar size={17} strokeWidth={1.8} />
            </div>
            <div>
              <h3 className="text-[16px] font-semibold leading-tight">
                {isEditing ? 'Edit Club Event' : 'New Club Event'}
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
              Event Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Sunday Waterfront Tempo Meetup"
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
              placeholder="Share pace groups, gear notes, or agenda..."
              maxLength={1000}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white resize-none"
            />
          </div>

          {/* Start & End Date/Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Start Date</label>
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => {
                  setStartDateStr(e.target.value);
                  if (endDateStr < e.target.value) setEndDateStr(e.target.value);
                }}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                <Clock size={12} />
                <span>Start Time</span>
              </label>
              <input
                type="time"
                value={startTimeStr}
                onChange={(e) => setStartTimeStr(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">End Date</label>
              <input
                type="date"
                value={endDateStr}
                min={startDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                <Clock size={12} />
                <span>End Time</span>
              </label>
              <input
                type="time"
                value={endTimeStr}
                onChange={(e) => setEndTimeStr(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white tabular-nums focus:outline-none focus:border-white"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              <Globe size={12} />
              <span>Timezone</span>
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

          {/* Location Type */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Location Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLocationType('in_person')}
                className={`h-11 px-3 rounded-xl border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  locationType === 'in_person'
                    ? 'bg-[#2554C6] border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                }`}
              >
                <MapPin size={14} />
                <span>In-Person</span>
              </button>
              <button
                type="button"
                onClick={() => setLocationType('virtual')}
                className={`h-11 px-3 rounded-xl border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  locationType === 'virtual'
                    ? 'bg-[#2554C6] border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                }`}
              >
                <Video size={14} />
                <span>Virtual Meeting</span>
              </button>
            </div>
          </div>

          {locationType === 'in_person' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Location / Address
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Central Park Reservoir Gate"
                  maxLength={200}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Meeting Point <span className="text-[#71717A] font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={meetingPoint}
                  onChange={(e) => setMeetingPoint(e.target.value)}
                  placeholder="e.g., Near the fountain by East Entrance"
                  maxLength={200}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Virtual Platform Label
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Google Meet / Zoom"
                  maxLength={200}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Meeting Link
                </label>
                <input
                  type="url"
                  value={virtualMeetingUrl}
                  onChange={(e) => setVirtualMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  maxLength={300}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                  Join Instructions / Passcode <span className="text-[#71717A] font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={virtualMeetingDetails}
                  onChange={(e) => setVirtualMeetingDetails(e.target.value)}
                  placeholder="Meeting ID, passcode, or prep notes..."
                  maxLength={400}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white resize-none"
                />
              </div>
            </div>
          )}

          {/* Optional Capacity & Waitlist Response Window */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                <Users size={12} />
                <span>Capacity (optional)</span>
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={capacityInput}
                onChange={(e) => setCapacityInput(e.target.value)}
                placeholder="Unlimited"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] tabular-nums focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
                Waitlist Claim Window
              </label>
              <select
                value={waitlistWindowHours}
                onChange={(e) => setWaitlistWindowHours(Number(e.target.value) as WaitlistWindowHours)}
                disabled={capacityInput.trim() === ''}
                className="w-full h-11 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white disabled:opacity-45"
              >
                <option value={1} className="bg-[#141414]">1 hour</option>
                <option value={6} className="bg-[#141414]">6 hours</option>
                <option value={24} className="bg-[#141414]">24 hours (Default)</option>
              </select>
            </div>
          </div>

          {isEditing && (
            <p className="text-[11.5px] text-[#71717A]">
              If you change the time, timezone, or location, members who RSVP&apos;d will be notified automatically.
            </p>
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
              <span>{isEditing ? 'Save Event' : 'Create Event'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
