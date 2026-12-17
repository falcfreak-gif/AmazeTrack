import React, { useState, useEffect } from 'react';
import { cn } from '@/src/lib/utils';
import { User } from 'lucide-react';

export const RtCard: React.FC<{ className?: string; children?: React.ReactNode; tappable?: boolean; onClick?: () => void }> = ({
  className,
  children,
  tappable = false,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={cn(
        'rt-card bg-[#141414] border border-[#262626] text-white rounded-2xl p-4 transition-colors',
        tappable && 'cursor-pointer hover:border-[#3F3F46] active:scale-[0.99]',
        className
      )}
    >
      {children}
    </div>
  );
};

export function RtChip({
  label,
  selected,
  onClick,
  className,
}: {
  label: string;
  selected: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-haptic="selection"
      onClick={onClick}
      className={cn(
        'h-9 px-3.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer active:scale-95 border',
        selected
          ? 'bg-white text-[#0A0A0A] border-white font-semibold'
          : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white hover:border-[#3F3F46]',
        className
      )}
    >
      {label}
    </button>
  );
}

export function RtAvatar({
  src,
  alt = 'Avatar',
  size = 48,
  className,
}: {
  src?: string;
  alt?: string;
  size?: number;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  return (
    <div
      className={cn(
        'rounded-full overflow-hidden border border-[#2E2E32] bg-[#1C1C1E] text-white flex items-center justify-center shrink-0 select-none',
        className
      )}
      style={{ width: size, height: size }}
    >
      {src && !imgError ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-[#1C1C1E] flex items-center justify-center font-semibold text-white">
          {alt && alt !== 'Avatar' && alt.trim() && alt.toUpperCase() !== 'TG' && alt.toLowerCase() !== 'tandemgo' && alt.toLowerCase() !== 'amazetrack' ? (
            <span
              className="tracking-tight select-none text-white"
              style={{ fontSize: Math.max(12, Math.round(size * 0.42)) }}
            >
              {alt.trim().charAt(0).toUpperCase()}
            </span>
          ) : (
            <User size={Math.max(14, Math.round(size * 0.46))} strokeWidth={1.6} className="text-[#A1A1AA]" />
          )}
        </div>
      )}
    </div>
  );
}
