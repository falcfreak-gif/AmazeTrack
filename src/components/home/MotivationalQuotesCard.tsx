import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  RotateCcw,
  Copy,
  Check,
  X,
} from 'lucide-react';
import {
  HealthBenefitSlide,
  getCuratedDailyBenefits,
  getTodayKey,
} from '@/src/data/dailyQuotes';
import { cn } from '@/src/lib/utils';

const CACHE_PREFIX = 'rt_daily_health_benefits_v5_';
const MIN_COLORFUL_SLIDES = 8;

interface BenefitCardPalette {
  id: string;
  bg: string;
  controlBg: string;
  name: string;
}

// 8 signature Spotify Lyrics Preview–inspired solid rich color palettes
const BENEFIT_CARD_PALETTES: BenefitCardPalette[] = [
  { id: 'emerald', bg: '#1B7A43', controlBg: 'rgba(0,0,0,0.24)', name: 'Emerald' },
  { id: 'teal', bg: '#0F766E', controlBg: 'rgba(0,0,0,0.24)', name: 'Teal' },
  { id: 'terracotta', bg: '#B44E21', controlBg: 'rgba(0,0,0,0.22)', name: 'Terracotta' },
  { id: 'cobalt', bg: '#2554C7', controlBg: 'rgba(0,0,0,0.24)', name: 'Cobalt' },
  { id: 'ochre', bg: '#A85200', controlBg: 'rgba(0,0,0,0.22)', name: 'Amber Ochre' },
  { id: 'violet', bg: '#6D28D9', controlBg: 'rgba(0,0,0,0.24)', name: 'Violet' },
  { id: 'berry', bg: '#B81D65', controlBg: 'rgba(0,0,0,0.24)', name: 'Berry' },
  { id: 'scarlet', bg: '#D61C06', controlBg: 'rgba(0,0,0,0.22)', name: 'Scarlet' },
];

/**
 * Splits a health benefit explanation into 3-4 crisp, scannable stacked lines
 * matching the bold Spotify preview cadence.
 */
function splitBenefitIntoLines(text: string): string[] {
  const cleaned = text.replace(/^["“]+|["”]+$/g, '').trim();
  if (!cleaned) return [];

  const rawClauses = cleaned
    .split(/(?<=[.!?;—])\s+|,\s+(?=[A-Za-z]{3,})/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const clause of rawClauses) {
    if (clause.length <= 44) {
      lines.push(clause);
    } else {
      const words = clause.split(/\s+/);
      let current = '';
      for (const word of words) {
        if ((current + ' ' + word).trim().length > 36 && current.length > 0) {
          lines.push(current.trim());
          current = word;
        } else {
          current = (current + ' ' + word).trim();
        }
      }
      if (current.trim()) lines.push(current.trim());
    }
  }

  const balanced: string[] = [];
  for (const line of lines) {
    if (balanced.length > 0 && line.split(/\s+/).length <= 2 && balanced[balanced.length - 1].length < 34) {
      balanced[balanced.length - 1] = `${balanced[balanced.length - 1]} ${line}`;
    } else {
      balanced.push(line);
    }
  }

  return balanced.slice(0, 4);
}

function ensureEightDistinctBenefits(
  rawSlides: HealthBenefitSlide[],
  dateStr: string,
  packOffset: number
): HealthBenefitSlide[] {
  const fallbackPool = getCuratedDailyBenefits(dateStr, packOffset, MIN_COLORFUL_SLIDES + 4);
  const seenFoods = new Set<string>();
  const combined: HealthBenefitSlide[] = [];

  for (const slide of [...rawSlides, ...fallbackPool]) {
    const normalizedFood = (slide.food || '').trim().toLowerCase();
    const normalizedHeadline = (slide.headline || '').trim();
    if (!normalizedFood || !normalizedHeadline || seenFoods.has(normalizedFood)) continue;
    seenFoods.add(normalizedFood);
    const idx = combined.length;
    const palette = BENEFIT_CARD_PALETTES[idx % BENEFIT_CARD_PALETTES.length];
    combined.push({
      ...slide,
      id: slide.id || `benefit-${dateStr}-${packOffset}-${idx}`,
      accent: palette.bg,
    });
    if (combined.length >= MIN_COLORFUL_SLIDES) break;
  }

  return combined;
}

export function MotivationalQuotesCard() {
  const [currentDateKey, setCurrentDateKey] = useState<string>(() => getTodayKey());
  const [packOffset, setPackOffset] = useState<number>(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [slides, setSlides] = useState<HealthBenefitSlide[]>(() => {
    const today = getTodayKey();
    try {
      const cached = localStorage.getItem(`${CACHE_PREFIX}${today}_0`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length >= MIN_COLORFUL_SLIDES && parsed[0]?.food && parsed[0]?.headline) {
          return ensureEightDistinctBenefits(parsed, today, 0);
        }
      }
    } catch {
      // ignore storage errors
    }
    return ensureEightDistinctBenefits(
      getCuratedDailyBenefits(today, 0, MIN_COLORFUL_SLIDES),
      today,
      0
    );
  });

  const [likedMap, setLikedMap] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('rt_liked_benefits');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Clean up legacy quote caches from localStorage
  useEffect(() => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('rt_daily_quotes_') ||
            (key.startsWith('rt_daily_health_benefits_') && !key.startsWith(CACHE_PREFIX)))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage cleanup errors
    }
  }, []);

  const loadDailyBenefits = useCallback(
    async (dateStr: string, offset: number, forceRefresh: boolean = false) => {
      const cacheKey = `${CACHE_PREFIX}${dateStr}_${offset}`;

      if (!forceRefresh) {
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length >= MIN_COLORFUL_SLIDES && parsed[0]?.food && parsed[0]?.headline) {
              setSlides(ensureEightDistinctBenefits(parsed, dateStr, offset));
              setCurrentIndex(0);
              setActiveLineIdx(0);
              return;
            }
          }
        } catch {
          // continue to load
        }
      }

      const immediateCurated = ensureEightDistinctBenefits(
        getCuratedDailyBenefits(dateStr, offset, MIN_COLORFUL_SLIDES),
        dateStr,
        offset
      );
      setSlides(immediateCurated);
      setCurrentIndex(0);
      setActiveLineIdx(0);

      setIsLoading(true);
      try {
        const resp = await fetch(
          `/api/daily-quotes?date=${encodeURIComponent(dateStr)}&offset=${offset}${
            forceRefresh ? '&forceRefresh=true' : ''
          }`
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data.success && Array.isArray(data.benefits) && data.benefits.length > 0) {
            const normalized = ensureEightDistinctBenefits(data.benefits, dateStr, offset);
            setSlides(normalized);
            setCurrentIndex(0);
            setActiveLineIdx(0);
            try {
              localStorage.setItem(cacheKey, JSON.stringify(normalized));
            } catch {
              // ignore quota errors
            }
            return;
          }
        }
      } catch {
        // Curated local pack is already rendered seamlessly
      } finally {
        setIsLoading(false);
      }

      try {
        localStorage.setItem(cacheKey, JSON.stringify(immediateCurated));
      } catch {
        // ignore quota errors
      }
    },
    []
  );

  useEffect(() => {
    const syncDateIfChanged = () => {
      const actualToday = getTodayKey();
      if (actualToday !== currentDateKey) {
        setCurrentDateKey(actualToday);
        setPackOffset(0);
        loadDailyBenefits(actualToday, 0, true);
      }
    };

    const checkDateInterval = setInterval(syncDateIfChanged, 60000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDateIfChanged();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncDateIfChanged);

    return () => {
      clearInterval(checkDateInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncDateIfChanged);
    };
  }, [currentDateKey, loadDailyBenefits]);

  useEffect(() => {
    loadDailyBenefits(currentDateKey, packOffset, false);
  }, [currentDateKey, packOffset, loadDailyBenefits]);

  const nextSlide = useCallback(() => {
    setCurrentIndex((prev) => (slides.length > 0 ? (prev + 1) % slides.length : 0));
    setActiveLineIdx(0);
  }, [slides.length]);

  const prevSlide = useCallback(() => {
    setCurrentIndex((prev) =>
      slides.length > 0 ? (prev - 1 + slides.length) % slides.length : 0
    );
    setActiveLineIdx(0);
  }, [slides.length]);

  const safeIndex = slides.length > 0 ? Math.min(currentIndex, slides.length - 1) : 0;
  const current = slides[safeIndex];
  const palette = BENEFIT_CARD_PALETTES[safeIndex % BENEFIT_CARD_PALETTES.length];

  const benefitLines = useMemo(
    () => (current ? splitBenefitIntoLines(current.headline) : []),
    [current]
  );

  // Gently advance the highlighted line
  useEffect(() => {
    if (isPaused || benefitLines.length <= 1) return;
    const lineTimer = setInterval(() => {
      setActiveLineIdx((prev) => (prev + 1) % benefitLines.length);
    }, 2200);
    return () => clearInterval(lineTimer);
  }, [benefitLines.length, safeIndex, isPaused]);

  // Auto-advance daily benefit slides smoothly
  useEffect(() => {
    if (isPaused || isExpanded || slides.length <= 1) return;
    timerRef.current = setInterval(() => {
      nextSlide();
    }, 7500);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [safeIndex, isPaused, isExpanded, slides.length, nextSlide]);

  const handleShuffleBenefits = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextOffset = (packOffset + 1) % 6;
    setPackOffset(nextOffset);
    loadDailyBenefits(currentDateKey, nextOffset, true);
  };

  const handleCopyBenefit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!current) return;

    const textToCopy = `${current.food} (${current.bodySystem}): ${current.headline} — ${current.keyNutrient}`;
    navigator.clipboard
      .writeText(textToCopy)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;

    if (diff > 36) {
      nextSlide();
    } else if (diff < -36) {
      prevSlide();
    }

    setTouchStartX(null);
    setIsPaused(false);
  };

  const toggleLike = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setLikedMap((prev) => {
      const updated = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem('rt_liked_benefits', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  if (!current) return null;

  return (
    <>
      {/* Daily Food & Body Health Benefits Card */}
      <section
        aria-label="Daily food and health benefits"
        className="relative w-full rounded-[22px] overflow-hidden select-none transition-colors duration-500 ease-out"
        style={{ backgroundColor: palette.bg }}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="p-5 sm:p-6 flex flex-col justify-between min-h-[248px] sm:min-h-[264px]">
          {/* Top Row: Clean unboxed metadata header + subtle action icons */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 text-white">
              <span className="font-display text-[15px] sm:text-[16px] font-bold tracking-tight truncate">
                Daily Benefits
              </span>
              <span aria-hidden="true" className="text-white/60 text-[13px] shrink-0">·</span>
              <span className="text-[12.5px] font-medium text-white/85 truncate">
                {current.bodySystem}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-haptic="selection"
                onClick={handleCopyBenefit}
                style={{ backgroundColor: palette.controlBg }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white hover:opacity-90 active:scale-90 transition-all cursor-pointer"
                title="Copy benefit"
                aria-label="Copy health benefit"
              >
                {copied ? <Check size={13} strokeWidth={2.2} /> : <Copy size={13} strokeWidth={2} />}
              </button>

              <button
                type="button"
                data-haptic="selection"
                onClick={handleShuffleBenefits}
                disabled={isLoading}
                style={{ backgroundColor: palette.controlBg }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white hover:opacity-90 disabled:opacity-50 active:scale-90 transition-all cursor-pointer"
                title="Refresh daily benefits"
                aria-label="Refresh daily benefits"
              >
                <RotateCcw size={13} strokeWidth={2} className={isLoading ? 'animate-spin' : ''} />
              </button>

              <button
                type="button"
                data-haptic="selection"
                onClick={(e) => toggleLike(current.id, e)}
                style={{ backgroundColor: palette.controlBg }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white hover:opacity-90 active:scale-90 transition-all cursor-pointer"
                title="Save favorite benefit"
                aria-label="Favorite health benefit"
              >
                <Heart
                  size={13}
                  strokeWidth={2}
                  className={likedMap[current.id] ? 'fill-white text-white' : 'text-white'}
                />
              </button>
            </div>
          </div>

          {/* Food Subject + Stacked Bold Health Benefit Lines */}
          <div className="my-4 space-y-2 sm:space-y-2.5">
            <div className="text-[12px] font-bold tracking-wide text-white/90">
              {current.food}
            </div>
            {benefitLines.map((line, idx) => {
              const isHighlighted = idx === activeLineIdx;
              return (
                <p
                  key={`${current.id}-line-${idx}`}
                  onClick={() => setActiveLineIdx(idx)}
                  className={cn(
                    'font-display text-[19px] sm:text-[22px] font-bold leading-[1.24] tracking-[-0.02em] transition-colors duration-300 cursor-pointer',
                    isHighlighted ? 'text-white' : 'text-[#090909]'
                  )}
                >
                  {line}
                </p>
              );
            })}
            <p className="font-display text-[13px] sm:text-[14px] font-semibold text-[#090909]/85 pt-1">
              {current.keyNutrient}
            </p>
          </div>

          {/* Bottom Row: White Pill CTA (left) + 8-Slide Controls (right) */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              data-haptic="medium"
              onClick={() => setIsExpanded(true)}
              className="px-5 py-2.5 rounded-full bg-white hover:bg-white/90 text-[#0A0A0A] font-display font-bold text-[13px] tracking-tight active:scale-95 transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              Show benefits
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {/* 8 Slide Indicators */}
              <div className="flex items-center gap-1">
                {slides.map((s, i) => (
                  <button
                    key={s.id || i}
                    type="button"
                    data-haptic="selection"
                    onClick={() => {
                      setCurrentIndex(i);
                      setActiveLineIdx(0);
                    }}
                    aria-label={`View benefit ${i + 1} of ${slides.length}`}
                    className="h-1.5 rounded-full transition-all duration-300 cursor-pointer"
                    style={{
                      width: i === safeIndex ? '18px' : '6px',
                      backgroundColor: i === safeIndex ? '#FFFFFF' : 'rgba(0,0,0,0.34)',
                    }}
                  />
                ))}
              </div>

              {/* Prev / Next Stepper */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={prevSlide}
                  style={{ backgroundColor: palette.controlBg }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white hover:opacity-90 active:scale-90 transition-all cursor-pointer"
                  aria-label="Previous benefit"
                >
                  <ChevronLeft size={15} strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={nextSlide}
                  style={{ backgroundColor: palette.controlBg }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white hover:opacity-90 active:scale-90 transition-all cursor-pointer"
                  aria-label="Next benefit"
                >
                  <ChevronRight size={15} strokeWidth={2.2} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Screen Daily Health Benefits Reader Modal */}
      {isExpanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex flex-col justify-between p-5 sm:p-8 pt-[max(1.5rem,var(--safe-top))] pb-[max(1.75rem,var(--safe-bottom))] transition-colors duration-500 overflow-y-auto"
            style={{ backgroundColor: palette.bg }}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3 max-w-xl w-full mx-auto">
              <div className="min-w-0">
                <span className="font-display text-[17px] font-bold text-white block leading-tight truncate">
                  {current.food}
                </span>
                <span className="text-[12px] font-semibold text-white/80 tabular-nums">
                  {current.bodySystem} · {safeIndex + 1} of {slides.length}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={handleCopyBenefit}
                  style={{ backgroundColor: palette.controlBg }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer active:scale-90 transition-transform"
                  aria-label="Copy health benefit"
                >
                  {copied ? <Check size={16} strokeWidth={2.2} /> : <Copy size={16} strokeWidth={2} />}
                </button>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={(e) => toggleLike(current.id, e)}
                  style={{ backgroundColor: palette.controlBg }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer active:scale-90 transition-transform"
                  aria-label="Favorite health benefit"
                >
                  <Heart
                    size={16}
                    strokeWidth={2}
                    className={likedMap[current.id] ? 'fill-white text-white' : 'text-white'}
                  />
                </button>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setIsExpanded(false)}
                  style={{ backgroundColor: palette.controlBg }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer active:scale-90 transition-transform"
                  aria-label="Close benefits view"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
            </div>

            {/* Full-Screen Benefit Lines */}
            <div className="max-w-xl w-full mx-auto my-auto py-8 space-y-4">
              {benefitLines.map((line, idx) => {
                const isHighlighted = idx === activeLineIdx;
                return (
                  <p
                    key={`expanded-${current.id}-${idx}`}
                    onClick={() => setActiveLineIdx(idx)}
                    className={cn(
                      'font-display text-[25px] sm:text-[32px] font-bold leading-[1.2] tracking-[-0.025em] transition-colors duration-300 cursor-pointer',
                      isHighlighted ? 'text-white' : 'text-[#090909]'
                    )}
                  >
                    {line}
                  </p>
                );
              })}
              <p className="font-display text-[16px] sm:text-[18px] font-bold text-[#090909]/85 pt-2">
                {current.keyNutrient}
              </p>
            </div>

            {/* Bottom 8-Card Swatch Bar + Next/Prev */}
            <div className="max-w-xl w-full mx-auto space-y-4">
              <div className="grid grid-cols-8 gap-2">
                {slides.map((s, idx) => {
                  const p = BENEFIT_CARD_PALETTES[idx % BENEFIT_CARD_PALETTES.length];
                  const active = idx === safeIndex;
                  return (
                    <button
                      key={`swatch-${s.id || idx}`}
                      type="button"
                      data-haptic="selection"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setActiveLineIdx(0);
                      }}
                      aria-label={`Jump to ${s.food}`}
                      className={cn(
                        'h-7 rounded-lg transition-all cursor-pointer',
                        active ? 'ring-2 ring-white scale-105' : 'opacity-75 hover:opacity-100'
                      )}
                      style={{
                        backgroundColor: p.bg,
                        border: '1.5px solid rgba(255,255,255,0.45)',
                      }}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={prevSlide}
                  className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-display font-bold text-[13px] flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                >
                  <ChevronLeft size={15} strokeWidth={2.2} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={nextSlide}
                  className="px-6 py-2.5 rounded-full bg-white hover:bg-white/90 text-[#0A0A0A] font-display font-bold text-[13px] flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                >
                  <span>Next benefit</span>
                  <ChevronRight size={15} strokeWidth={2.2} />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
