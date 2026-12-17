import React from 'react';
import { cn } from '@/src/lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const RtInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-11 w-full rounded-xl bg-[#141414] border border-[#262626] px-4 py-2',
          'text-white text-[14px] placeholder:text-[#71717A]',
          'focus:outline-none focus:border-white focus:ring-1 focus:ring-white/30',
          'disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
RtInput.displayName = 'RtInput';
