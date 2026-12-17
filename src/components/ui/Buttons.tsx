import React from 'react';
import { cn } from '@/src/lib/utils';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
}

export const RtPrimaryButton = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, children, isLoading, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        data-haptic="medium"
        disabled={isLoading || disabled}
        className={cn(
          'h-11 w-full rounded-xl bg-white text-[#0A0A0A] hover:bg-zinc-200 font-semibold',
          'text-[13.5px] tracking-tight flex items-center justify-center transition-colors',
          'disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] cursor-pointer',
          className
        )}
        {...props}
      >
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin text-current" /> : children}
      </button>
    );
  }
);
RtPrimaryButton.displayName = 'RtPrimaryButton';

export const RtOutlineButton = React.forwardRef<HTMLButtonElement, ButtonProps & { variant?: 'on-dark' | 'on-light' }>(
  ({ className, children, isLoading, disabled, variant = 'on-dark', ...props }, ref) => {
    return (
      <button
        ref={ref}
        data-haptic="light"
        disabled={isLoading || disabled}
        className={cn(
          'h-11 w-full rounded-xl transition-colors cursor-pointer',
          'font-medium text-[13.5px] tracking-tight flex items-center justify-center',
          variant === 'on-dark'
            ? 'bg-[#141414] border border-[#2A2A2A] text-white hover:bg-[#1E1E1E] hover:border-[#3F3F46]'
            : 'border border-zinc-300 text-[#0A0A0A] bg-white hover:bg-zinc-100',
          'disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]',
          className
        )}
        {...props}
      >
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : children}
      </button>
    );
  }
);
RtOutlineButton.displayName = 'RtOutlineButton';

export const RtGhostButton = React.forwardRef<HTMLButtonElement, ButtonProps & { variant?: 'on-dark' | 'on-light' }>(
  ({ className, children, isLoading, disabled, variant = 'on-dark', ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={isLoading || disabled}
        className={cn(
          'h-10 w-full rounded-xl bg-transparent cursor-pointer',
          'font-medium text-[13px] flex items-center justify-center transition-colors',
          variant === 'on-dark'
            ? 'text-[#A1A1AA] hover:text-white'
            : 'text-[#0A0A0A]',
          'disabled:opacity-45 disabled:cursor-not-allowed active:opacity-80',
          className
        )}
        {...props}
      >
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : children}
      </button>
    );
  }
);
RtGhostButton.displayName = 'RtGhostButton';
