import React from 'react';
import { cn } from '@/src/lib/utils';

export type BuilderSymbolVariant = 'arcs' | 'link' | 'twins';

/**
 * Authentic AWS Builder Center Tri-Symbol Color System:
 * - blue  (#5EA3FF) -> 'arcs'  (Focus, Time, Solo Runs & Events)
 * - coral (#DF724A) -> 'link'  (Tandem Link, Duo Runs & Moments)
 * - lime  (#C8F169) -> 'twins' (Crew Collective, Groups & Daily Conditioning)
 * - ink   (#141416) -> Crisp dark geometric silhouette inside each colored block
 */
export const BUILDER_COLORS = {
  blue: '#E4E4E7',
  coral: '#FFFFFF',
  lime: '#A1A1AA',
  ink: '#0A0A0A',
  silver: '#E4E4E7',
} as const;

export const BUILDER_VARIANT_META: Record<
  BuilderSymbolVariant,
  { bg: string; label: string; glyphColor: string }
> = {
  arcs: { bg: '#222225', label: 'Focus & Time', glyphColor: '#FFFFFF' },
  link: { bg: '#FFFFFF', label: 'Tandem Link', glyphColor: '#0A0A0A' },
  twins: { bg: '#1C1C1E', label: 'Crew Collective', glyphColor: '#D4D4D8' },
};

/**
 * Pure geometric SVG silhouettes inspired by the AWS Builder Center tri-symbol system:
 * - 'arcs'  : Two opposing semicircles stacked vertically
 * - 'link'  : Single diagonal organic metaball link (45°)
 * - 'twins' : Twin vertical organic metaballs side-by-side
 */
export function BuilderSymbolGlyph({
  variant,
  size = 20,
  color = 'currentColor',
  className,
}: {
  variant: BuilderSymbolVariant;
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0 block', className)}
      aria-hidden="true"
    >
      {variant === 'arcs' && (
        <>
          {/* Top downward semicircle */}
          <path d="M 14 15 H 86 A 36 31 0 0 1 14 15 Z" fill={color} />
          {/* Bottom upward semicircle */}
          <path d="M 14 85 A 36 31 0 0 1 86 85 Z" fill={color} />
        </>
      )}

      {variant === 'link' && (
        <g transform="rotate(45 50 50)">
          <path
            d="M 50 11 C 60 11 68 18.5 68 27.5 C 68 33.5 64.5 38.5 60.5 42 C 57.4 45 57.4 55 60.5 58 C 64.5 61.5 68 66.5 68 72.5 C 68 81.5 60 89 50 89 C 40 89 32 81.5 32 72.5 C 32 66.5 35.5 61.5 39.5 58 C 42.6 55 42.6 45 39.5 42 C 35.5 38.5 32 33.5 32 27.5 C 32 18.5 40 11 50 11 Z"
            fill={color}
          />
        </g>
      )}

      {variant === 'twins' && (
        <>
          {/* Left vertical metaball */}
          <path
            d="M 29 14 C 38.2 14 45 20.8 45 29 C 45 34.4 42.2 39 38.8 42.5 C 36.2 45.2 36.2 54.8 38.8 57.5 C 42.2 61 45 65.6 45 71 C 45 79.2 38.2 86 29 86 C 19.8 86 13 79.2 13 71 C 13 65.6 15.8 61 19.2 57.5 C 21.8 54.8 21.8 45.2 19.2 42.5 C 15.8 39 13 34.4 13 29 C 13 20.8 19.8 14 29 14 Z"
            fill={color}
          />
          {/* Right vertical metaball */}
          <path
            d="M 71 14 C 80.2 14 87 20.8 87 29 C 87 34.4 84.2 39 80.8 42.5 C 78.2 45.2 78.2 54.8 80.8 57.5 C 84.2 61 87 65.6 87 71 C 87 79.2 80.2 86 71 86 C 61.8 86 55 79.2 55 71 C 55 65.6 57.8 61 61.2 57.5 C 63.8 54.8 63.8 45.2 61.2 42.5 C 57.8 39 55 34.4 55 29 C 55 20.8 61.8 14 71 14 Z"
            fill={color}
          />
        </>
      )}
    </svg>
  );
}

/**
 * Vibrant AWS Builder geometric color tile carrying its crisp dark ink symbol.
 */
export function BuilderSymbolTile({
  variant,
  size = 36,
  radius = 'rounded-xl',
  className,
}: {
  variant: BuilderSymbolVariant;
  size?: number;
  radius?: string;
  className?: string;
}) {
  const { bg, glyphColor } = BUILDER_VARIANT_META[variant];
  const glyphSize = Math.round(size * 0.62);

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center shrink-0 select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_8px_20px_-6px_rgba(0,0,0,0.45)]',
        radius,
        className
      )}
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
      }}
      aria-hidden="true"
    >
      <BuilderSymbolGlyph
        variant={variant}
        size={glyphSize}
        color={glyphColor}
      />
    </span>
  );
}

/**
 * Signature AWS Builder 3-block tri-symbol strip (Blue Arcs · Coral Link · Lime Twins).
 */
export function BuilderTriStrip({
  orientation = 'horizontal',
  tileSize = 26,
  className,
}: {
  orientation?: 'horizontal' | 'vertical';
  tileSize?: number;
  className?: string;
}) {
  const isVertical = orientation === 'vertical';
  const glyphSize = Math.round(tileSize * 0.62);

  return (
    <div
      className={cn(
        'inline-flex overflow-hidden shrink-0 select-none shadow-[0_8px_22px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.3)]',
        isVertical ? 'flex-col rounded-xl' : 'flex-row rounded-xl',
        className
      )}
      aria-hidden="true"
    >
      {(['arcs', 'link', 'twins'] as BuilderSymbolVariant[]).map((variant) => (
        <span
          key={variant}
          className="inline-flex items-center justify-center"
          style={{
            width: tileSize,
            height: tileSize,
            backgroundColor: BUILDER_VARIANT_META[variant].bg,
          }}
        >
          <BuilderSymbolGlyph
            variant={variant}
            size={glyphSize}
            color={BUILDER_VARIANT_META[variant].glyphColor}
          />
        </span>
      ))}
    </div>
  );
}
