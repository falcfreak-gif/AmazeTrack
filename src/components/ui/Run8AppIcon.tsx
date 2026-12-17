import React from 'react';

interface Run8AppIconProps {
  size?: number | string;
  className?: string;
  rounded?: boolean;
}

/**
 * AmazeTrack Official App Logo
 */
export function Run8AppIcon({ size = 48, className = '', rounded = true }: Run8AppIconProps) {
  const dimension = typeof size === 'number' ? `${size}px` : size;

  return (
    <div 
      className={`relative inline-flex items-center justify-center shrink-0 overflow-hidden border border-white/15 bg-black ring-1 ring-white/10 ${rounded ? 'rounded-2xl' : ''} ${className}`}
      style={{ width: dimension, height: dimension }}
    >
      <img
        src="/assets/aistudio/logo_tandem_go__eb4a1e40.jpeg"
        alt="AmazeTrack Logo"
        className="w-full h-full object-cover object-[50%_47%] scale-[1.14] block select-none brand-logo"
        draggable={false}
      />
    </div>
  );
}

export const TandemGoAppIcon = Run8AppIcon;
export const AppLogo = Run8AppIcon;
