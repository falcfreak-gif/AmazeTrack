import React, { useEffect, useState } from 'react';
import type { HealthyRecipe } from '@/src/types/nutrition';

function hashRecipeSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface RecipeVisualProps {
  recipe: HealthyRecipe;
  className?: string;
}

export const RecipeVisual: React.FC<RecipeVisualProps> = React.memo(
  ({ recipe, className = 'w-full h-full' }) => {
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
      setImgFailed(false);
    }, [recipe.id]);

    if (!imgFailed) {
      return (
        <img
          src={`/assets/recipes/${recipe.id}.jpg`}
          alt={recipe.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${className} object-cover`}
        />
      );
    }

    const seed = hashRecipeSeed(recipe.id);
    const [c1, c2, c3] = recipe.accentColors;
    const rot = (seed % 36) - 18;
    const gradId = `rg-${recipe.id}`;

    return (
      <svg
        viewBox="0 0 320 200"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={recipe.name}
        className={`${className} block select-none`}
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="42%" r="65%">
            <stop offset="0%" stopColor={c1} stopOpacity="0.28" />
            <stop offset="55%" stopColor="#18181B" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#0E0E10" stopOpacity="1" />
          </radialGradient>
        </defs>

        <rect width="320" height="200" fill={`url(#${gradId})`} />

        <circle cx="160" cy="100" r="82" fill="#141416" stroke="#27272A" strokeWidth="1.5" />
        <circle cx="160" cy="100" r="68" fill="#18181B" stroke="#303036" strokeWidth="1" />

        {recipe.visualArchetype === 'dosa' && (
          <g transform={`translate(160 102) rotate(${rot * 0.4})`}>
            <path d="M-54,18 Q-10,-46 54,-12 Q18,32 -54,18 Z" fill={c1} opacity="0.9" />
            <path d="M-46,16 Q-4,-30 44,-8" fill="none" stroke="#FDE68A" strokeWidth="2" opacity="0.55" />
            <circle cx="-38" cy="-22" r="14" fill="#27272A" stroke="#3F3F46" />
            <circle cx="-38" cy="-22" r="10" fill={c2} />
            <circle cx="42" cy="24" r="13" fill="#27272A" stroke="#3F3F46" />
            <circle cx="42" cy="24" r="9" fill={c3} />
          </g>
        )}

        {recipe.visualArchetype === 'idli' && (
          <g transform="translate(160 100)">
            <circle cx="-26" cy="-12" r="22" fill="#F4F4F5" />
            <circle cx="24" cy="-14" r="22" fill="#E4E4E7" />
            <circle cx="-2" cy="24" r="22" fill="#FAFAFA" />
            <circle cx="40" cy="22" r="15" fill="#27272A" stroke="#3F3F46" />
            <circle cx="40" cy="22" r="11" fill={c2} />
            <circle cx="-36" cy="26" r="13" fill="#27272A" stroke="#3F3F46" />
            <circle cx="-36" cy="26" r="9" fill={c1} />
          </g>
        )}

        {recipe.visualArchetype === 'smoothie' && (
          <g transform="translate(160 100)">
            <rect x="-26" y="-44" width="52" height="92" rx="16" fill="#27272A" stroke="#52525B" strokeWidth="1.5" />
            <rect x="-22" y="-26" width="44" height="68" rx="12" fill={c1} opacity="0.92" />
            <path d="M-22,2 Q0,-6 22,2 L22,30 Q22,42 10,42 L-10,42 Q-22,42 -22,30 Z" fill={c2} opacity="0.55" />
            <line x1="8" y1="-26" x2="22" y2="-62" stroke="#F4F4F5" strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="-8" cy="-24" r="5" fill={c3} />
            <circle cx="5" cy="-26" r="4" fill="#FDE047" />
          </g>
        )}

        {recipe.visualArchetype === 'thali' && (
          <g transform="translate(160 100)">
            <circle cx="-24" cy="-22" r="19" fill="#27272A" stroke="#3F3F46" />
            <circle cx="-24" cy="-22" r="14" fill={c1} />
            <circle cx="26" cy="-22" r="19" fill="#27272A" stroke="#3F3F46" />
            <circle cx="26" cy="-22" r="14" fill={c2} />
            <ellipse cx="-16" cy="22" rx="28" ry="18" fill="#D4D4D8" opacity="0.9" />
            <ellipse cx="-12" cy="24" rx="24" ry="14" fill="#E4E4E7" opacity="0.7" />
            <circle cx="32" cy="20" r="16" fill="#27272A" stroke="#3F3F46" />
            <circle cx="32" cy="20" r="12" fill={c3} />
          </g>
        )}

        {(recipe.visualArchetype === 'grilled_plate' || recipe.visualArchetype === 'skillet_egg') && (
          <g transform={`translate(160 100) rotate(${rot * 0.25})`}>
            <ellipse cx="-14" cy="4" rx="34" ry="22" fill={c1} />
            <line x1="-32" y1="-8" x2="-4" y2="18" stroke="#18181B" strokeWidth="2.5" opacity="0.35" />
            <line x1="-22" y1="-12" x2="6" y2="14" stroke="#18181B" strokeWidth="2.5" opacity="0.35" />
            <circle cx="30" cy="-16" r="16" fill={c2} />
            <circle cx="24" cy="24" r="17" fill={c3} />
            <circle cx="36" cy="18" r="9" fill="#FACC15" opacity="0.9" />
          </g>
        )}

        {(recipe.visualArchetype === 'grain_bowl' ||
          recipe.visualArchetype === 'curry_bowl' ||
          recipe.visualArchetype === 'salad_bowl' ||
          recipe.visualArchetype === 'oats_bowl') && (
          <g transform="translate(160 100)">
            <circle cx="0" cy="0" r="54" fill="#202024" stroke="#3F3F46" strokeWidth="1.5" />
            <path d="M-46,0 A46,46 0 0,1 4,-46 L0,0 Z" fill={c1} opacity="0.88" />
            <path d="M4,-46 A46,46 0 0,1 46,4 L0,0 Z" fill={c2} opacity="0.85" />
            <path d="M46,4 A46,46 0 0,1 -46,0 L0,0 Z" fill={c3} opacity="0.82" />
            <circle cx="0" cy="0" r="14" fill="#FDE047" opacity="0.88" />
            <circle cx="-18" cy="16" r="5" fill="#FAFAFA" opacity="0.7" />
            <circle cx="18" cy="-14" r="4" fill="#FAFAFA" opacity="0.7" />
          </g>
        )}

        {(recipe.visualArchetype === 'wrap_roti' || recipe.visualArchetype === 'snack_plate') && (
          <g transform={`translate(160 100) rotate(${rot * 0.35})`}>
            <rect x="-46" y="-26" width="92" height="26" rx="13" fill="#D4D4D8" />
            <rect x="-42" y="-22" width="32" height="18" rx="9" fill={c1} />
            <rect x="-40" y="6" width="84" height="24" rx="12" fill="#E4E4E7" />
            <circle cx="26" cy="18" r="10" fill={c2} />
            <circle cx="-12" cy="18" r="9" fill={c3} />
          </g>
        )}
      </svg>
    );
  }
);
