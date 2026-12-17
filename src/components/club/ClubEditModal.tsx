import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Globe, Lock, Mail, Loader2, ImagePlus, Tag, Check, MapPin } from 'lucide-react';
import {
  CLUB_SPORT_OPTIONS,
  CLUB_TAG_OPTIONS,
  type ClubItem,
  type ClubPrivacy,
  type ClubSportId,
  getAvailableTimezones,
  getPrivacyMeta,
} from '@/src/types/club';
import { MAP_ACTIVITY_GROUPS } from '@/src/types/mapActivity';
import { updateClubSettings } from '@/src/services/clubService';
import { compressPosterImage } from '@/src/utils/posterImage';
import { EventLocationMap } from '@/src/components/community/EventLocationMap';
import { cn } from '@/src/lib/utils';

interface ClubEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ClubItem;
  onSaved?: (msg: string) => void;
}

const PRIVACY_OPTIONS: { id: ClubPrivacy; icon: React.ComponentType<any> }[] = [
  { id: 'public', icon: Globe },
  { id: 'private', icon: Lock },
  { id: 'invite_only', icon: Mail },
];

export function ClubEditModal({ isOpen, onClose, club, onSaved }: ClubEditModalProps) {
  const [name, setName] = useState(club.name);
  const [description, setDescription] = useState(club.description || '');
  const [sport, setSport] = useState<ClubSportId>(club.sport || 'running');
  const [tags, setTags] = useState<string[]>(club.tags || []);
  const [isGlobal, setIsGlobal] = useState<boolean>(club.isGlobal ?? true);
  const [location, setLocation] = useState(club.location || '');
  const [locationLat, setLocationLat] = useState<number | null>(club.locationLat ?? null);
  const [locationLng, setLocationLng] = useState<number | null>(club.locationLng ?? null);
  const [showMap, setShowMap] = useState(false);
  const [timezone, setTimezone] = useState(club.timezone || 'UTC');
  const [privacy, setPrivacy] = useState<ClubPrivacy>(club.privacy);
  const [coverPhotoUrl, setCoverPhotoUrl] = useState(club.coverPhotoUrl || '');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const timezones = useMemo(() => getAvailableTimezones(), []);

  useEffect(() => {
    if (!isOpen) return;
    setName(club.name);
    setDescription(club.description || '');
    setSport(club.sport || 'running');
    setTags(Array.isArray(club.tags) ? club.tags.slice(0, 3) : []);
    setIsGlobal(club.isGlobal ?? (!club.location || club.location.toLowerCase() === 'global'));
    setLocation(club.location === 'Global' ? '' : club.location || '');
    setLocationLat(club.locationLat ?? null);
    setLocationLng(club.locationLng ?? null);
    setTimezone(club.timezone || 'UTC');
    setPrivacy(club.privacy);
    setCoverPhotoUrl(club.coverPhotoUrl || '');
    setShowMap(false);
    setError('');
  }, [isOpen, club]);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleTag = (tag: string) => {
    setTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 3) {
        setError('Maximum 3 tags allowed.');
        return prev;
      }
      setError('');
      return [...prev, tag];
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError('');
    try {
      const compressed = await compressPosterImage(file);
      setCoverPhotoUrl(compressed);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setError('Club name must be at least 3 characters.');
      return;
    }
    if (!isGlobal && location.trim().length < 2) {
      setError('Please enter a location or switch the club to Global.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateClubSettings(club.id, {
        name: name.trim(),
        description: description.trim(),
        sport,
        tags,
        isGlobal,
        location: isGlobal ? 'Global' : location.trim(),
        locationLat: isGlobal ? null : locationLat,
        locationLng: isGlobal ? null : locationLng,
        timezone,
        privacy,
        coverPhotoUrl,
      });
      onSaved?.('Club settings updated.');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update club settings.');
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
        className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-2xl text-white max-h-[88dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between shrink-0">
          <h3 className="text-[16px] font-semibold">Edit Club Settings</h3>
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

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px]">
              {error}
            </div>
          )}

          {/* Club Image */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Club Image</label>
            <div className="relative h-28 rounded-xl overflow-hidden bg-[#0A0A0A] border border-[#262626]">
              {coverPhotoUrl && (
                <img src={coverPhotoUrl} alt={name} className="w-full h-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-2.5 right-2.5 h-8 px-3 rounded-lg bg-[#141414]/95 border border-[#3F3F46] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {uploadingImage ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />}
                <span>Change Photo</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Club Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13.5px] text-white focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Sport</label>
            <select
              value={sport}
              onChange={(e) => setSport(e.target.value as ClubSportId)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white"
            >
              <option value="multisport" className="bg-[#141414]">
                All Sports
              </option>
              {MAP_ACTIVITY_GROUPS.map((group) => (
                <optgroup key={group} label={group} className="bg-[#141414]">
                  {CLUB_SPORT_OPTIONS.filter((opt) => opt.id !== 'multisport' && opt.group === group).map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#141414]">
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-medium text-[#A1A1AA]">Tags (up to 3)</label>
              <span className="text-[11px] text-[#71717A] tabular-nums">{tags.length}/3</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CLUB_TAG_OPTIONS.map((tag) => {
                const selected = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer',
                      selected
                        ? 'bg-[#2554C6] border-[#2554C6] text-white'
                        : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:border-[#3F3F46]'
                    )}
                  >
                    {selected ? <Check size={11} /> : <Tag size={10} />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white resize-none"
            />
          </div>

          {/* Location */}
          <div className="space-y-2">
            <label className="block text-[12px] font-medium text-[#A1A1AA]">Location</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsGlobal(true)}
                className={cn(
                  'h-9 rounded-xl border text-[12px] font-semibold cursor-pointer',
                  isGlobal
                    ? 'bg-[#2554C6] border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                )}
              >
                Global
              </button>
              <button
                type="button"
                onClick={() => setIsGlobal(false)}
                className={cn(
                  'h-9 rounded-xl border text-[12px] font-semibold cursor-pointer',
                  !isGlobal
                    ? 'bg-[#2554C6] border-[#2554C6] text-white'
                    : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA]'
                )}
              >
                Local Area
              </button>
            </div>
            {!isGlobal && (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  maxLength={120}
                  placeholder="City or area"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white"
                />
                <button
                  type="button"
                  onClick={() => setShowMap((v) => !v)}
                  className="text-[11.5px] text-[#93C5FD] inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin size={11} />
                  <span>{showMap ? 'Hide map' : 'Pick pin on map'}</span>
                </button>
                {showMap && (
                  <div className="rounded-xl overflow-hidden border border-[#262626]">
                    <EventLocationMap
                      mode="picker"
                      lat={locationLat}
                      lng={locationLng}
                      locationName={location}
                      heightClass="h-40"
                      onChangeLocation={({ lat, lng, resolvedName }) => {
                        setLocationLat(lat);
                        setLocationLng(lng);
                        if (resolvedName && !location.trim()) setLocation(resolvedName);
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Timezone */}
          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">
              Weekly Reset Timezone (Sun 11:59 PM)
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white focus:outline-none focus:border-white"
            >
              {timezones.map((tz) => (
                <option key={tz} value={tz} className="bg-[#141414]">
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#A1A1AA] mb-1.5">Privacy Setting</label>
            <div className="space-y-2">
              {PRIVACY_OPTIONS.map((opt) => {
                const meta = getPrivacyMeta(opt.id);
                const Icon = opt.icon;
                const active = privacy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPrivacy(opt.id)}
                    className={`w-full p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#2554C6]/15 border-[#2554C6] text-white'
                        : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:border-[#3F3F46]'
                    }`}
                  >
                    <Icon
                      size={15}
                      className={`shrink-0 mt-0.5 ${active ? 'text-[#93C5FD]' : 'text-[#71717A]'}`}
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-white">{meta.label}</p>
                      <p className="text-[11.5px] text-[#A1A1AA] mt-0.5 leading-snug">{meta.summary}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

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
              <span>Save Settings</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
