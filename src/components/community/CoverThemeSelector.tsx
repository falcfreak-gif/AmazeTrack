import React, { useState, useRef } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Check,
  Compass,
  Dumbbell,
  Trophy,
  Camera,
  Flame,
  Loader2,
} from 'lucide-react';
import {
  ALL_COVER_THEMES,
  DEFAULT_EMBER_COVER_URL,
  EventCategory,
} from '@/src/types/event';
import { EmberCoverThumb } from '@/src/components/community/EmberCoverThumb';
import { compressPosterImage } from '@/src/utils/posterImage';

interface CoverThemeSelectorProps {
  selectedCoverUrl: string;
  onSelectCover: (url: string) => void;
  previewTitle?: string;
  previewSubtitle?: string;
  compact?: boolean;
  preferredCategory?: EventCategory;
}

const CATEGORIES = [
  { id: 'all', label: 'All Posters', icon: ImageIcon },
  { id: 'distance', label: 'Distance', icon: Compass },
  { id: 'non_track', label: 'Strength', icon: Dumbbell },
  { id: 'sports', label: 'Sports', icon: Trophy },
  { id: 'glass', label: 'Abstract', icon: Flame },
];

export function CoverThemeSelector({
  selectedCoverUrl,
  onSelectCover,
  previewTitle,
  previewSubtitle,
  compact = false,
  preferredCategory,
}: CoverThemeSelectorProps) {
  const [activeTab, setActiveTab] = useState<'presets' | 'upload'>('presets');
  const [selectedCategory, setSelectedCategory] = useState<string>(preferredCategory || 'all');
  const [uploadError, setUploadError] = useState('');
  const [compressing, setCompressing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredThemes =
    selectedCategory === 'all'
      ? ALL_COVER_THEMES
      : ALL_COVER_THEMES.filter((t) => t.category === selectedCategory);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError('');
    setCompressing(true);
    try {
      const compressedDataUrl = await compressPosterImage(file);
      onSelectCover(compressedDataUrl);
    } catch (err: any) {
      setUploadError(err?.message || 'Could not process image. Try another photo.');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (compact) {
    return (
      <div className="space-y-2.5">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept="image/*"
          className="hidden"
        />
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#A1A1AA]">Poster image</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={compressing}
            className="text-[#93C5FD] hover:text-white font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
          >
            {compressing ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
            <span>{compressing ? 'Optimizing...' : 'Upload custom poster'}</span>
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {filteredThemes.map((theme) => {
            const isCurrent = selectedCoverUrl === theme.url;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectCover(theme.url)}
                className={`h-14 w-24 shrink-0 rounded-xl overflow-hidden relative border transition-all cursor-pointer ${
                  isCurrent
                    ? 'border-white opacity-100 ring-1 ring-white'
                    : 'border-[#262626] opacity-75 hover:opacity-100'
                }`}
                title={theme.label}
              >
                <EmberCoverThumb
                  src={theme.url}
                  alt={theme.label}
                  className="w-full h-full object-cover"
                />
                {isCurrent && (
                  <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center">
                    <Check size={10} strokeWidth={3} />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {uploadError && <p className="text-[11.5px] text-rose-400">{uploadError}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Live Poster Preview */}
      <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-[#262626] bg-[#0A0A0A]">
        <EmberCoverThumb
          src={selectedCoverUrl || DEFAULT_EMBER_COVER_URL}
          alt="Selected Event Poster"
          className="w-full h-full object-cover"
        />
        {(previewTitle || previewSubtitle) && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3.5">
            {previewTitle && (
              <h4 className="text-[14px] font-semibold text-white truncate">{previewTitle}</h4>
            )}
            {previewSubtitle && (
              <p className="text-[11.5px] text-[#D4D4D8] truncate">{previewSubtitle}</p>
            )}
          </div>
        )}
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 bg-[#1C1C1E] border border-[#262626] p-1 rounded-xl gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('presets')}
          className={`h-9 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'presets'
              ? 'bg-white text-[#0A0A0A] font-semibold'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <ImageIcon size={13} strokeWidth={1.75} />
          <span>Sport Presets</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('upload')}
          className={`h-9 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'upload'
              ? 'bg-white text-[#0A0A0A] font-semibold'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <Upload size={13} strokeWidth={1.75} />
          <span>Upload Poster</span>
        </button>
      </div>

      {activeTab === 'presets' ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`h-8 px-3 rounded-lg text-[11.5px] font-medium shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                    isSelected
                      ? 'bg-[#2554C6] text-white border-[#2554C6] font-semibold'
                      : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Icon size={12} strokeWidth={1.75} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-0.5 no-scrollbar">
            {filteredThemes.map((theme) => {
              const isCurrent = selectedCoverUrl === theme.url;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => onSelectCover(theme.url)}
                  className={`aspect-[16/10] rounded-xl overflow-hidden relative border transition-all group text-left cursor-pointer ${
                    isCurrent
                      ? 'border-white ring-1 ring-white'
                      : 'border-[#262626] opacity-80 hover:opacity-100 hover:border-[#3F3F46]'
                  }`}
                >
                  <EmberCoverThumb
                    src={theme.url}
                    alt={theme.label}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5">
                    <span className="text-[10.5px] font-medium text-white leading-tight block truncate">
                      {theme.label}
                    </span>
                  </div>
                  {isCurrent && (
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center">
                      <Check size={11} strokeWidth={3} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="p-4 bg-[#1C1C1E] border border-[#262626] rounded-2xl text-center space-y-3">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={compressing}
            className="w-full p-6 border border-dashed border-[#3F3F46] hover:border-white rounded-2xl cursor-pointer transition-colors flex flex-col items-center justify-center gap-2 group disabled:opacity-50"
          >
            <div className="w-11 h-11 rounded-full bg-[#141414] border border-[#262626] text-white flex items-center justify-center group-hover:scale-105 transition-transform">
              {compressing ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} strokeWidth={1.75} />}
            </div>
            <div>
              <p className="text-[13px] font-semibold text-white">
                {compressing ? 'Optimizing poster...' : 'Upload event poster photo'}
              </p>
              <p className="text-[11.5px] text-[#A1A1AA] mt-0.5">
                JPG, PNG, or WebP · automatically resized for fast loading
              </p>
            </div>
          </button>

          {uploadError && <p className="text-[12px] text-rose-400 font-medium">{uploadError}</p>}
        </div>
      )}
    </div>
  );
}
