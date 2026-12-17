import React, { useState } from 'react';
import { getCountryName } from '@/src/utils/countryUtils';

interface CountryFlagProps {
  countryCode?: string;
  size?: 'xxs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showCode?: boolean;
  className?: string;
}

export const CountryFlag: React.FC<CountryFlagProps> = ({
  countryCode,
  size = 'sm',
  showCode = false,
  className = ''
}) => {
  const [hasError, setHasError] = useState(false);
  const code = (countryCode && countryCode.trim().length === 2 ? countryCode.trim() : 'US').toUpperCase();
  const lowerCode = code.toLowerCase();
  const name = getCountryName(countryCode);

  // Standard flag aspect ratios (~4:3 or 3:2) with crisp dimensions
  const sizeMap = {
    xxs: { w: 'w-[11px]', h: 'h-[8px]', text: 'text-[7px]', radius: 'rounded-[2px]' },
    xs: { w: 'w-[16px]', h: 'h-[12px]', text: 'text-[9px]', radius: 'rounded-[3px]' },
    sm: { w: 'w-[20px]', h: 'h-[15px]', text: 'text-[10px]', radius: 'rounded-[3px]' },
    md: { w: 'w-[26px]', h: 'h-[19px]', text: 'text-[11px]', radius: 'rounded-[3px]' },
    lg: { w: 'w-[32px]', h: 'h-[23px]', text: 'text-[12px]', radius: 'rounded-[3px]' },
    xl: { w: 'w-[42px]', h: 'h-[30px]', text: 'text-[13px]', radius: 'rounded-[3px]' }
  };

  const currentSize = sizeMap[size] || sizeMap.sm;

  return (
    <span 
      className={`inline-flex items-center space-x-1.5 shrink-0 select-none align-middle ${className}`}
      title={`${name} (${code})`}
    >
      <span 
        className={`relative inline-block ${currentSize.w} ${currentSize.h} ${currentSize.radius} overflow-hidden shadow-xs border border-white/25 bg-black/40 shrink-0`}
      >
        {!hasError ? (
          <img
            src={`https://flagcdn.com/${lowerCode}.svg`}
            srcSet={`https://flagcdn.com/w40/${lowerCode}.png 1x, https://flagcdn.com/w80/${lowerCode}.png 2x`}
            alt={`${name} flag`}
            className="w-full h-full object-cover block"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setHasError(true)}
          />
        ) : (
          <span className={`w-full h-full flex items-center justify-center font-bold text-white ${currentSize.text} bg-[#262626]`}>
            {code}
          </span>
        )}
      </span>
      {showCode && (
        <span className="text-[10px] font-mono font-bold tracking-wider opacity-75 uppercase">
          {code}
        </span>
      )}
    </span>
  );
};

