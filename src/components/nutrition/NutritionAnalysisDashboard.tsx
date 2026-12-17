import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Check,
  Loader2,
  BookmarkCheck,
  AlertTriangle,
  ArrowLeft,
  Scale,
  CheckCircle2,
  AlertCircle,
  Lightbulb,
  Search,
  RefreshCw,
} from 'lucide-react';
import {
  buildAnalysisFromReferenceItem,
  scaleNutrientProfile,
  searchNutritionReference,
} from '@/src/data/nutritionReferenceDb';
import {
  addEntryToFoodLog,
  generateFoodAiInsights,
  getNutritionDayKey,
  saveFoodScanRecord,
} from '@/src/services/nutritionService';

const SCANNER_ICON_COLOR = '#B44D20';
import type {
  DailyNutritionTargets,
  FoodLogEntry,
  FoodScanAnalysis,
  NutrientProfile,
} from '@/src/types/nutrition';

interface NutritionAnalysisDashboardProps {
  analysis: FoodScanAnalysis;
  targets: DailyNutritionTargets;
  onBack: () => void;
  onUpdateAnalysis: (updated: FoodScanAnalysis) => void;
  onLoggedToDaily: (foodName: string) => void;
  onSavedHistory?: (foodName: string) => void;
}

function fmtVal(val: number | null | undefined, unit = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val}${unit}`;
}

export const NutritionAnalysisDashboard: React.FC<NutritionAnalysisDashboardProps> = ({
  analysis,
  targets,
  onBack,
  onUpdateAnalysis,
  onLoggedToDaily,
  onSavedHistory,
}) => {
  const autoInsightRequestedRef = useRef<Set<string>>(new Set());

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [basis, setBasis] = useState<'serving' | 'per100g'>(
    analysis.perServing ? 'serving' : 'per100g'
  );
  const [customGrams, setCustomGrams] = useState<string>(
    analysis.estimatedWeightGrams ? String(analysis.estimatedWeightGrams) : ''
  );
  const [mealSlot, setMealSlot] = useState<FoodLogEntry['mealSlot']>('lunch');
  const [isLogging, setIsLogging] = useState(false);
  const [loggedDone, setLoggedDone] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedDone, setSavedDone] = useState(false);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const [showDishRefiner, setShowDishRefiner] = useState(false);
  const [dishQuery, setDishQuery] = useState('');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    setBasis(analysis.perServing ? 'serving' : 'per100g');
    setCustomGrams(analysis.estimatedWeightGrams ? String(analysis.estimatedWeightGrams) : '');
    setInsightsError(null);
    setShowDishRefiner(false);
  }, [analysis.id, analysis.foodName]);

  const refinerFoods = useMemo(() => searchNutritionReference(dishQuery, 10), [dishQuery]);

  const numericCustomGrams = useMemo(() => {
    const n = Number(customGrams);
    return Number.isFinite(n) && n > 0 && n <= 5000 ? n : null;
  }, [customGrams]);

  const effectivePerServing: NutrientProfile | null = useMemo(() => {
    if (
      numericCustomGrams &&
      analysis.estimatedWeightGrams &&
      numericCustomGrams !== analysis.estimatedWeightGrams
    ) {
      if (analysis.per100g) {
        return scaleNutrientProfile(analysis.per100g, numericCustomGrams / 100);
      }
      if (analysis.perServing) {
        return scaleNutrientProfile(
          analysis.perServing,
          numericCustomGrams / analysis.estimatedWeightGrams
        );
      }
    }
    return analysis.perServing;
  }, [analysis, numericCustomGrams]);

  const activeProfile =
    basis === 'per100g' ? analysis.per100g : effectivePerServing || analysis.per100g;

  const macroCalorieSplit = useMemo(() => {
    const p = activeProfile?.proteinG ?? 0;
    const c = activeProfile?.carbsG ?? 0;
    const f = activeProfile?.fatG ?? 0;
    const pCal = p * 4;
    const cCal = c * 4;
    const fCal = f * 9;
    const total = pCal + cCal + fCal;
    if (total <= 0) return { pPct: 0, cPct: 0, fPct: 0 };
    return {
      pPct: Math.round((pCal / total) * 100),
      cPct: Math.round((cCal / total) * 100),
      fPct: Math.max(0, 100 - Math.round((pCal / total) * 100) - Math.round((cCal / total) * 100)),
    };
  }, [activeProfile]);

  const handleApplyWeightUpdate = async () => {
    if (!numericCustomGrams || !effectivePerServing) return;
    const updated: FoodScanAnalysis = {
      ...analysis,
      estimatedWeightGrams: Math.round(numericCustomGrams),
      portionSizeLabel: `${Math.round(numericCustomGrams)}g (confirmed portion)`,
      portionConfirmationNeeded: false,
      perServing: effectivePerServing,
    };
    onUpdateAnalysis(updated);
  };

  const handleSwapDish = (item: (typeof refinerFoods)[number]) => {
    const rebuilt = buildAnalysisFromReferenceItem(item, {
      weightGrams: numericCustomGrams || item.typicalServingGrams,
      imageDataUrl: analysis.imageDataUrl,
      sourceLabel: `${item.source} (Confirmed Dish)`,
    });
    const updated: FoodScanAnalysis = {
      ...rebuilt,
      id: analysis.id,
    };
    autoInsightRequestedRef.current.delete(`${analysis.id}:${analysis.foodName}`);
    setShowDishRefiner(false);
    setDishQuery('');
    onUpdateAnalysis(updated);
  };

  const handleGenerateInsights = async () => {
    setLoadingInsights(true);
    setInsightsError(null);
    try {
      const insights = await generateFoodAiInsights({
        foodName: analysis.foodName,
        category: analysis.category,
        portionSizeLabel: numericCustomGrams
          ? `${Math.round(numericCustomGrams)}g`
          : analysis.portionSizeLabel,
        estimatedWeightGrams: numericCustomGrams || analysis.estimatedWeightGrams,
        perServing: effectivePerServing || analysis.per100g,
        per100g: analysis.per100g,
        ingredientsText:
          analysis.ingredientsText ||
          analysis.ingredients.map((i) => `${i.name} (${i.estimatedGrams}g)`).join(', '),
        targets,
      });
      onUpdateAnalysis({ ...analysis, aiInsights: insights });
    } catch (err: any) {
      setInsightsError(
        err?.requiresApiKey
          ? 'GEMINI_API_KEY is not configured in environment secrets.'
          : err?.message || 'Unable to generate AI insights right now.'
      );
    } finally {
      setLoadingInsights(false);
    }
  };

  // Stage 2 async AI Insights: auto-load in background when online and macros are present
  useEffect(() => {
    const requestKey = `${analysis.id}:${analysis.foodName}`;
    if (
      analysis.aiInsights ||
      !isOnline ||
      loadingInsights ||
      !(effectivePerServing || analysis.per100g) ||
      autoInsightRequestedRef.current.has(requestKey)
    ) {
      return;
    }
    autoInsightRequestedRef.current.add(requestKey);
    handleGenerateInsights();
  }, [analysis.id, analysis.foodName, analysis.aiInsights, isOnline]);

  const handleAddToLog = async () => {
    const p = effectivePerServing || analysis.per100g;
    if (!p) return;
    setIsLogging(true);
    try {
      await addEntryToFoodLog({
        dayKey: getNutritionDayKey(),
        mealSlot,
        foodName: analysis.foodName,
        sourceType: analysis.sourceType,
        sourceLabel: analysis.sourceLabel,
        servings: 1,
        weightGrams: numericCustomGrams || analysis.estimatedWeightGrams || null,
        calories: Math.round(p.calories ?? 0),
        proteinG: Number((p.proteinG ?? 0).toFixed(1)),
        carbsG: Number((p.carbsG ?? 0).toFixed(1)),
        fatG: Number((p.fatG ?? 0).toFixed(1)),
        fibreG: Number((p.fibreG ?? 0).toFixed(1)),
        sugarG: p.sugarG ?? null,
        sodiumMg: p.sodiumMg ?? null,
        scanId: analysis.id,
        createdAt: Date.now(),
      });
      setLoggedDone(true);
      onLoggedToDaily(analysis.foodName);
      setTimeout(() => setLoggedDone(false), 2400);
    } finally {
      setIsLogging(false);
    }
  };

  const handleSaveScanHistory = async () => {
    setIsSaving(true);
    try {
      await saveFoodScanRecord({
        ...analysis,
        estimatedWeightGrams: numericCustomGrams || analysis.estimatedWeightGrams,
        perServing: effectivePerServing,
      });
      setSavedDone(true);
      onSavedHistory?.(analysis.foodName);
      setTimeout(() => setSavedDone(false), 2400);
    } finally {
      setIsSaving(false);
    }
  };

  const insights = analysis.aiInsights;

  return (
    <div className="space-y-4 pb-6">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="h-10 px-3.5 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft size={14} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={isSaving || savedDone}
          onClick={handleSaveScanHistory}
          className="h-10 px-3.5 rounded-full bg-[#141414] border border-[#262626] hover:border-white/40 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 size={13} color={SCANNER_ICON_COLOR} className="animate-spin" />
          ) : savedDone ? (
            <Check size={13} color={SCANNER_ICON_COLOR} />
          ) : (
            <BookmarkCheck size={13} color={SCANNER_ICON_COLOR} />
          )}
          <span>{savedDone ? 'Saved' : 'Save Scan'}</span>
        </button>
      </div>

      {/* Identified Food Banner Card */}
      <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
        <div className="flex items-start gap-3.5">
          {analysis.imageDataUrl && (
            <img
              src={analysis.imageDataUrl}
              alt={analysis.foodName}
              className="w-20 h-20 rounded-xl object-cover border border-[#262626] shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[#A1A1AA]">
              {analysis.sourceLabel} · Confidence:{' '}
              <span className="text-white capitalize">{analysis.confidence}</span>
              {analysis.offlineQueued ? ' · Queued for sync' : ''}
            </p>
            <h2 className="font-display text-[19px] font-bold text-white leading-snug mt-0.5">
              {analysis.foodName}
            </h2>
            <p className="text-[12px] text-[#A1A1AA] mt-0.5">
              {analysis.brand ? `${analysis.brand} · ` : ''}
              {analysis.category}
              {analysis.cuisine ? ` · ${analysis.cuisine}` : ''}
            </p>
            {(analysis.nutriScore || analysis.novaGroup) && (
              <p className="text-[11.5px] font-semibold text-white mt-1.5">
                {analysis.nutriScore ? `Nutri-Score ${analysis.nutriScore}` : ''}
                {analysis.nutriScore && analysis.novaGroup ? ' · ' : ''}
                {analysis.novaGroup ? `NOVA Group ${analysis.novaGroup}` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Portion Size Confirmation / Adjuster */}
        <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[#A1A1AA] flex items-center gap-1.5 font-medium">
              <Scale size={13} color={SCANNER_ICON_COLOR} />
              <span>Serving Weight</span>
            </span>
            <span className="text-white font-semibold">{analysis.portionSizeLabel}</span>
          </div>

          {analysis.portionConfirmationNeeded && (
            <p className="text-[11.5px] text-[#D4D4D8] flex items-start gap-1.5">
              <AlertTriangle size={13} color={SCANNER_ICON_COLOR} className="shrink-0 mt-0.5" />
              <span>
                {analysis.portionNotes ||
                  'Portion weight from photo may vary. Confirm gram weight below for higher accuracy.'}
              </span>
            </p>
          )}

          {(analysis.per100g || analysis.estimatedWeightGrams) && (
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="number"
                min={1}
                max={5000}
                value={customGrams}
                onChange={(e) => setCustomGrams(e.target.value)}
                placeholder="Grams (e.g. 200)"
                className="w-32 h-10 px-3 rounded-lg bg-[#141414] border border-[#262626] text-[12.5px] text-white tabular-nums focus:outline-none focus:border-white"
              />
              <span className="text-[11.5px] text-[#71717A]">grams</span>
              {numericCustomGrams &&
                analysis.estimatedWeightGrams &&
                Math.round(numericCustomGrams) !== analysis.estimatedWeightGrams && (
                  <button
                    type="button"
                    onClick={handleApplyWeightUpdate}
                    className="ml-auto h-9 px-3 rounded-lg bg-white text-[#0A0A0A] text-[11.5px] font-bold cursor-pointer"
                  >
                    Confirm Weight
                  </button>
                )}
            </div>
          )}
        </div>

        {/* Optional Dish Refinement Picker */}
        {analysis.scanMethod === 'camera' && (
          <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowDishRefiner((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-[12px] font-semibold text-white flex items-center gap-1.5">
                <RefreshCw size={13} color={SCANNER_ICON_COLOR} />
                <span>Wrong dish? Pick from verified foods</span>
              </span>
              <span className="text-[11px] text-[#A1A1AA] font-semibold">
                {showDishRefiner ? 'Close' : 'Change'}
              </span>
            </button>

            {showDishRefiner && (
              <div className="space-y-2 pt-1">
                <div className="relative">
                  <Search
                    size={14}
                    color={SCANNER_ICON_COLOR}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                  />
                  <input
                    type="text"
                    value={dishQuery}
                    onChange={(e) => setDishQuery(e.target.value)}
                    placeholder="Search Idli, Masala Dosa, Sambar, Biryani, Paneer..."
                    className="w-full h-10 pl-8 pr-3 rounded-lg bg-[#141414] border border-[#262626] text-[12px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {refinerFoods.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSwapDish(item)}
                      className="w-full px-3 py-2 rounded-lg bg-[#141414] border border-[#262626] hover:border-white/40 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="text-[12px] font-semibold text-white truncate">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-[#A1A1AA] tabular-nums shrink-0">
                        {item.per100g.calories ?? '--'} kcal/100g
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Nutrition Dashboard + Per 100g / Per Serving Switch */}
      <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#71717A]">
              Nutrition Breakdown
            </h3>
            <p className="text-[11.5px] text-[#A1A1AA] mt-0.5">
              {basis === 'per100g'
                ? 'Values per 100 grams'
                : `Estimated serving (${
                    numericCustomGrams
                      ? `${Math.round(numericCustomGrams)}g`
                      : analysis.portionSizeLabel
                  })`}
            </p>
          </div>

          <div className="inline-flex p-0.5 rounded-xl bg-[#0A0A0A] border border-[#262626]">
            <button
              type="button"
              disabled={!effectivePerServing}
              onClick={() => setBasis('serving')}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer disabled:opacity-35 ${
                basis === 'serving' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
              }`}
            >
              Per Serving
            </button>
            <button
              type="button"
              disabled={!analysis.per100g}
              onClick={() => setBasis('per100g')}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer disabled:opacity-35 ${
                basis === 'per100g' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
              }`}
            >
              Per 100g
            </button>
          </div>
        </div>

        {/* Calorie Banner + Macro Calorie Split Bar */}
        <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3.5 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="font-dotted text-[32px] font-bold text-white leading-none tabular-nums">
                {activeProfile?.calories !== null && activeProfile?.calories !== undefined
                  ? activeProfile.calories
                  : '--'}
              </span>
              <span className="text-[13px] text-[#A1A1AA] font-semibold ml-1.5">kcal</span>
            </div>
            <span className="text-[12px] text-[#71717A] tabular-nums">
              {fmtVal(activeProfile?.energyKj, ' kJ')}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-[12px]">
            <div className="space-y-1.5">
              <span className="text-[#71717A] block text-[10.5px]">Protein</span>
              <div>
                <strong className="text-white text-[15px] tabular-nums">
                  {fmtVal(activeProfile?.proteinG, 'g')}
                </strong>
                <span className="text-[10.5px] text-[#71717A] ml-1">({macroCalorieSplit.pPct}%)</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#1C1C1E] overflow-hidden">
                <div className="bg-white h-full rounded-full" style={{ width: `${macroCalorieSplit.pPct}%` }} />
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-[#71717A] block text-[10.5px]">Carbs</span>
              <div>
                <strong className="text-white text-[15px] tabular-nums">
                  {fmtVal(activeProfile?.carbsG, 'g')}
                </strong>
                <span className="text-[10.5px] text-[#71717A] ml-1">({macroCalorieSplit.cPct}%)</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#1C1C1E] overflow-hidden">
                <div className="bg-white h-full rounded-full" style={{ width: `${macroCalorieSplit.cPct}%` }} />
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-[#71717A] block text-[10.5px]">Total Fat</span>
              <div>
                <strong className="text-white text-[15px] tabular-nums">
                  {fmtVal(activeProfile?.fatG, 'g')}
                </strong>
                <span className="text-[10.5px] text-[#71717A] ml-1">({macroCalorieSplit.fPct}%)</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#1C1C1E] overflow-hidden">
                <div className="bg-white h-full rounded-full" style={{ width: `${macroCalorieSplit.fPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Macronutrient & Micronutrient Table ("Unavailable" when missing) */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Dietary Fibre</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.fibreG, 'g')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Sugar</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.sugarG, 'g')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Saturated Fat</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.saturatedFatG, 'g')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Weight</span>
            <span className="font-semibold text-white tabular-nums">
              {basis === 'per100g'
                ? '100g'
                : numericCustomGrams
                ? `${Math.round(numericCustomGrams)}g`
                : fmtVal(analysis.estimatedWeightGrams, 'g')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Sodium</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.sodiumMg, ' mg')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Potassium</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.potassiumMg, ' mg')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Calcium</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.calciumMg, ' mg')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#262626]">
            <span className="text-[#A1A1AA]">Iron</span>
            <span className="font-semibold text-white tabular-nums">
              {fmtVal(activeProfile?.ironMg, ' mg')}
            </span>
          </div>
        </div>
      </section>

      {/* Recognised Ingredients / Product Label Ingredients & Allergens */}
      {(analysis.ingredients.length > 0 ||
        analysis.ingredientsText ||
        (analysis.allergens && analysis.allergens.length > 0)) && (
        <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#71717A]">
            Ingredients & Composition
          </h3>

          {analysis.allergens && analysis.allergens.length > 0 && (
            <div className="rounded-xl bg-[#1C1C1E] border border-[#3F3F46] p-2.5 text-[12px] text-[#D4D4D8]">
              <strong className="text-white">Allergens:</strong> {analysis.allergens.join(', ')}
            </div>
          )}

          {analysis.ingredients.length > 0 && (
            <ul className="divide-y divide-[#262626]">
              {analysis.ingredients.map((ing, idx) => (
                <li
                  key={`${ing.name}-${idx}`}
                  className="py-2 flex items-center justify-between gap-2 text-[12.5px]"
                >
                  <div className="min-w-0">
                    <span className="text-white font-medium block truncate">{ing.name}</span>
                    <span className="text-[10.5px] text-[#71717A]">
                      {ing.source === 'database'
                        ? `DB Verified${ing.matchedDbName ? ` (${ing.matchedDbName})` : ''}`
                        : 'AI Estimated'}
                    </span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="text-white font-semibold block">{ing.estimatedGrams}g</span>
                    <span className="text-[10.5px] text-[#A1A1AA]">
                      {ing.calories !== null && ing.calories !== undefined
                        ? `${ing.calories} kcal`
                        : '--'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {analysis.ingredientsText && (
            <p className="text-[12px] text-[#A1A1AA] leading-relaxed">
              <strong className="text-white">Packaged Ingredients:</strong>{' '}
              {analysis.ingredientsText}
            </p>
          )}
        </section>
      )}

      {/* AI FOOD INSIGHTS SECTION */}
      <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white flex items-center gap-1.5">
            <Lightbulb size={14} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
            <span>AI FOOD INSIGHTS</span>
          </h3>
          <button
            type="button"
            disabled={loadingInsights || !isOnline}
            onClick={handleGenerateInsights}
            className="px-3 py-1 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-white/40 text-[11.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            {loadingInsights
              ? 'Analysing...'
              : !isOnline
              ? 'Offline'
              : insights
              ? 'Refresh'
              : 'Generate Insights'}
          </button>
        </div>

        {loadingInsights && !insights && (
          <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3.5 flex items-center gap-2.5 text-[12px] text-[#D4D4D8]">
            <Loader2 size={15} color={SCANNER_ICON_COLOR} className="animate-spin shrink-0" />
            <span>
              Generating Gemini nutrition coaching, workout timing &amp; meal improvements...
            </span>
          </div>
        )}

        {insightsError && (
          <div className="rounded-xl bg-[#1C1C1E] border border-[#3F3F46] p-3 text-[12px] text-[#D4D4D8]">
            {insightsError}
          </div>
        )}

        {insights ? (
          <div className="space-y-3 text-[12.5px]">
            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] uppercase tracking-wider font-bold text-white">
                  Recommendation: {insights.eatRecommendation || insights.qualityRating}
                </span>
                <span className="text-[11px] font-medium text-[#A1A1AA]">
                  {insights.qualityRating}
                </span>
              </div>

              <p className="text-white font-semibold">
                {insights.calorieSummary ||
                  `Contains ${effectivePerServing?.calories ?? analysis.per100g?.calories ?? '--'} kcal per serving`}
              </p>

              <p className="text-[#D4D4D8] leading-relaxed">
                {insights.recommendationReason || insights.overallQuality}
              </p>

              {insights.betterAlternative && (
                <div className="pt-1.5 border-t border-[#262626] text-white">
                  <strong>Try Something Better:</strong>{' '}
                  <span className="text-[#D4D4D8]">{insights.betterAlternative}</span>
                </div>
              )}
            </div>

            {insights.workoutTimingFit && (
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 text-[#D4D4D8]">
                <strong className="text-white block text-[11.5px] mb-1">
                  Workout Timing
                </strong>
                {insights.workoutTimingFit}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(insights.benefits || []).length > 0 && (
                <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-1.5">
                  <strong className="text-white text-[11.5px] flex items-center gap-1">
                    <CheckCircle2 size={13} color={SCANNER_ICON_COLOR} /> Body Benefits
                  </strong>
                  <ul className="space-y-1 text-[#D4D4D8] text-[12px]">
                    {(insights.benefits || []).map((b, i) => (
                      <li key={i}>• {b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(insights.disadvantages || []).length > 0 && (
                <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-1.5">
                  <strong className="text-white text-[11.5px] flex items-center gap-1">
                    <AlertCircle size={13} color={SCANNER_ICON_COLOR} /> Watch-Outs
                  </strong>
                  <ul className="space-y-1 text-[#D4D4D8] text-[12px]">
                    {(insights.disadvantages || []).map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {(insights.improvementSuggestions || []).length > 0 && (
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-1.5">
                <strong className="text-white text-[11.5px] flex items-center gap-1">
                  <Lightbulb size={13} color={SCANNER_ICON_COLOR} /> How to Improve This Meal
                </strong>
                <ul className="space-y-1 text-[#D4D4D8] text-[12px]">
                  {(insights.improvementSuggestions || []).map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[11px] text-[#71717A] italic">{insights.disclaimer}</p>
          </div>
        ) : !loadingInsights && !insightsError ? (
          <p className="text-[12px] text-[#71717A]">
            {!isOnline
              ? 'Connect to the internet to unlock Gemini AI Food Insights.'
              : 'Tap Generate Insights to see exact calories and whether this food benefits your body.'}
          </p>
        ) : null}
      </section>

      {/* Log Meal to Today's Nutrition Summary */}
      <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
        <div className="flex items-center justify-between text-[12px] text-[#A1A1AA]">
          <span>Log to Today&apos;s Intake</span>
          <span className="font-semibold text-white">
            {effectivePerServing?.calories ?? analysis.per100g?.calories ?? 0} kcal
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {(['breakfast', 'lunch', 'dinner', 'snack'] as FoodLogEntry['mealSlot'][]).map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => setMealSlot(slot)}
              className={`py-2 rounded-lg text-[11.5px] font-semibold capitalize border cursor-pointer ${
                mealSlot === slot
                  ? 'bg-white text-[#0A0A0A] border-white'
                  : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA]'
              }`}
            >
              {slot}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={isLogging || !(effectivePerServing || analysis.per100g)}
          onClick={handleAddToLog}
          className="w-full h-11 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] disabled:opacity-40"
        >
          {loggedDone ? (
            <>
              <Check size={16} color={SCANNER_ICON_COLOR} />
              <span>Logged to Today&apos;s Nutrition</span>
            </>
          ) : isLogging ? (
            <>
              <Loader2 size={15} color={SCANNER_ICON_COLOR} className="animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Plus size={16} color={SCANNER_ICON_COLOR} />
              <span>Add to My Food Log</span>
            </>
          )}
        </button>
      </section>
    </div>
  );
};
