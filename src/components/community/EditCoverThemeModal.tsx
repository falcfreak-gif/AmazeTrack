import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Image as ImageIcon } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { CoverThemeSelector } from '@/src/components/community/CoverThemeSelector';

interface EditCoverThemeModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: 'event' | 'community';
  targetId: string;
  title: string;
  subtitle?: string;
  currentCoverUrl: string;
  onCoverUpdated?: (newCoverUrl: string) => void;
}

export function EditCoverThemeModal({
  isOpen,
  onClose,
  targetType,
  targetId,
  title,
  subtitle,
  currentCoverUrl,
  onCoverUpdated,
}: EditCoverThemeModalProps) {
  const [selectedCover, setSelectedCover] = useState<string>(currentCoverUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedCover(currentCoverUrl);
      setError('');
    }
  }, [isOpen, currentCoverUrl]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSave = async () => {
    if (!targetId || !selectedCover) return;
    setSaving(true);
    setError('');

    try {
      const collectionName = targetType === 'event' ? 'events' : 'communities';
      const targetRef = doc(db, collectionName, targetId);

      const payload =
        targetType === 'event'
          ? { coverPhotoUrl: selectedCover, posterUrl: selectedCover }
          : { coverPhotoUrl: selectedCover };

      await updateDoc(targetRef, payload);

      onCoverUpdated?.(selectedCover);
      onClose();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `${targetType === 'event' ? 'events' : 'communities'}/${targetId}`
      );
      setError('Failed to update cover theme. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#141414] border border-[#262626] relative overflow-y-auto no-scrollbar max-h-[85dvh] text-white rounded-[24px] p-5 animate-in fade-in zoom-in-95 duration-200 space-y-4"
      >
        {/* Header */}
        <div className="relative z-10 flex items-center justify-between pb-2.5 border-b border-[#262626]">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center">
              <ImageIcon size={16} strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-[15px] font-bold tracking-tight text-white">
                Edit {targetType === 'event' ? 'Event' : 'Group'} Cover
              </h3>
              <p className="text-[11px] text-[#A1A1AA]">Select or upload cover artwork</p>
            </div>
          </div>
          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Cover Theme Selector */}
        <CoverThemeSelector
          selectedCoverUrl={selectedCover}
          onSelectCover={setSelectedCover}
          previewTitle={title}
          previewSubtitle={subtitle}
        />

        {error && (
          <p className="text-[12px] text-[#D4D4D8] font-semibold">{error}</p>
        )}

        {/* Action Buttons */}
        <div className="pt-2 flex items-center space-x-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-11 flex-1 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-11 flex-[2] rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] text-[13px] font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Applying...' : 'Apply Cover'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

