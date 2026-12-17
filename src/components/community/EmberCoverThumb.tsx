import React, { useEffect, useState } from 'react';
import { DEFAULT_EMBER_COVER_URL } from '@/src/types/event';

interface EmberCoverThumbProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export function EmberCoverThumb({ src, alt, className = 'w-full h-full object-cover' }: EmberCoverThumbProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string>(src || DEFAULT_EMBER_COVER_URL);

  useEffect(() => {
    setResolvedSrc(src || DEFAULT_EMBER_COVER_URL);
  }, [src]);

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (resolvedSrc !== DEFAULT_EMBER_COVER_URL) {
          setResolvedSrc(DEFAULT_EMBER_COVER_URL);
        }
      }}
      className={className}
    />
  );
}
