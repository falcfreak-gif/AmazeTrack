import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Clock,
  Star,
  Plus,
  Lightbulb,
  Loader2,
  Check,
  ChefHat,
  Flame,
} from 'lucide-react';
import { RecipeVisual } from './RecipeVisual';
import { scaleNutrientProfile } from '@/src/data/nutritionReferenceDb';
import {
  addEntryToFoodLog,
  generateFoodAiInsights,
  getNutritionDayKey,
} from '@/src/services/nutritionService';
import type {
  DailyNutritionTargets,
  FoodAiInsights,
  FoodLogEntry,
  HealthyRecipe,
} from '@/src/types/nutrition';

const SCANNER_ICON_COLOR = '#B44D20';

interface RecipeDetailModalProps {
  recipe: HealthyRecipe | null;
  isFavorite: boolean;
  targets: DailyNutritionTargets;
  onClose: () => void;
  onToggleFavorite: (recipe: HealthyRecipe) => void;
  onLoggedToDaily: (recipeName: string) => void;
}

function fmt(val: number | null | undefined, unit = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val}${unit}`;
}

export const RecipeDetailModal: React.FC<RecipeDetailModalProps> = ({
  recipe,
  isFavorite,
  targets,
  onClose,
  onToggleFavorite,
  onLoggedToDaily,
}) => {
  const [servingsCount, setServingsCount] = useState(1);
  const [mealSlot, setMealSlot] = useState<FoodLogEntry['mealSlot']>('lunch');
  const [basis, setBasis] = useState<'serving' | 'per100g'>('serving');
  const [isLogging, setIsLogging] = useState(false);
  const [loggedSuccess, setLoggedSuccess] = useState(false);
  const [insights, setInsights] = useState<FoodAiInsights | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const scaledPerServing = useMemo(() => {
    if (!recipe) return null;
    return scaleNutrientProfile(recipe.perServing, servingsCount);
  }, [recipe, servingsCount]);

  if (!recipe) return null;

  const activeProfile = basis === 'per100g' ? recipe.per100g : scaledPerServing || recipe.perServing;
  const totalTime = recipe.prepTimeMin + recipe.cookTimeMin;
  const servingWeight = Math.round((recipe.totalWeightGrams / recipe.servings) * servingsCount);

  const handleLogMeal = async () => {
    const p = scaledPerServing || recipe.perServing;
    setIsLogging(true);
    try {
      await addEntryToFoodLog({
        dayKey: getNutritionDayKey(),
        mealSlot,
        foodName: servingsCount !== 1 ? `${recipe.name} (${servingsCount}x)` : recipe.name,
        sourceType: 'recipe_db',
        sourceLabel: 'Healthy Recipe Catalog (USDA/IFCT)',
        servings: servingsCount,
        weightGrams: servingWeight,
        calories: Math.round(p.calories ?? 0),
        proteinG: Number((p.proteinG ?? 0).toFixed(1)),
        carbsG: Number((p.carbsG ?? 0).toFixed(1)),
        fatG: Number((p.fatG ?? 0).toFixed(1)),
        fibreG: Number((p.fibreG ?? 0).toFixed(1)),
        sugarG: p.sugarG ?? null,
        sodiumMg: p.sodiumMg ?? null,
        recipeId: recipe.id,
        createdAt: Date.now(),
      });
      setLoggedSuccess(true);
      onLoggedToDaily(recipe.name);
      setTimeout(() => setLoggedSuccess(false), 2200);
    } finally {
      setIsLogging(false);
    }
  };

  const handleGetInsights = async () => {
    setLoadingInsights(true);
    setInsightsError(null);
    try {
      const res = await generateFoodAiInsights({
        foodName: recipe.name,
        category: `${recipe.cuisine} · ${recipe.mealType}`,
        portionSizeLabel: `${servingsCount} serving (${servingWeight}g)`,
        estimatedWeightGrams: servingWeight,
        perServing: scaledPerServing || recipe.perServing,
        per100g: recipe.per100g,
        ingredientsText: recipe.ingredients.map((i) => `${i.name} (${i.quantityText})`).join(', '),
        targets,
      });
      setInsights(res);
    } catch (err: any) {
      setInsightsError(
        err?.requiresApiKey
          ? 'Configure GEMINI_API_KEY in environment secrets to generate personalized Gemini insights.'
          : err?.message || 'Unable to generate AI insights right now.'
      );
    } finally {
      setLoadingInsights(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-[#0A0A0A] text-white flex flex-col overflow-hidden"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      {/* Top Bar */}
      <header className="h-14 px-4 flex items-center justify-between border-b border-[#262626] bg-[#141414] shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-3 rounded-full bg-[#1C1C1E] border border-[#262626] text-[12.5px] font-semibold flex items-center gap-1.5 text-white hover:border-[#3F3F46] cursor-pointer"
        >
          <X size={15} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
          <span>Close</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(recipe)}
            aria-label={isFavorite ? 'Remove from favorites' : 'Save recipe'}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              isFavorite
                ? 'bg-white text-[#0A0A0A] border-white'
                : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA] hover:text-white'
            }`}
          >
            <Star
              size={16}
              strokeWidth={1.75}
              color={SCANNER_ICON_COLOR}
              fill={isFavorite ? SCANNER_ICON_COLOR : 'none'}
            />
          </button>
        </div>
      </header>

      {/* Scrollable Recipe Content */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-touch px-4 py-4">
        <div className="max-w-lg mx-auto space-y-5 pb-8">
          {/* Hero Dish Visual */}
          <div className="relative h-52 rounded-2xl overflow-hidden border border-[#262626] bg-[#141414]">
            <RecipeVisual recipe={recipe} className="w-full h-full" />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/65 to-transparent" />
            <div className="absolute bottom-3 left-3.5 right-3.5">
              <p className="text-[11px] font-semibold text-[#D4D4D8]">
                {recipe.cuisine} · {recipe.mealType} · {totalTime} min · {recipe.difficulty}
              </p>
              <h2 className="font-display text-[20px] font-bold tracking-tight text-white leading-snug mt-0.5">
                {recipe.name}
              </h2>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold text-white">
              {recipe.categories
                .filter((cat) =>
                  ['Protein Rich', 'Weight Loss', 'Cutting', 'Weight Gain', 'High Fibre'].includes(cat)
                )
                .join(' · ') || recipe.categories.slice(0, 3).join(' · ')}
            </p>
            <p className="text-[13.5px] text-[#A1A1AA] leading-relaxed">{recipe.description}</p>
          </div>

          {/* Servings & View Basis Controls */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#71717A]">
                  Nutrition Breakdown
                </p>
                <p className="text-[12px] text-[#A1A1AA] mt-0.5">
                  {basis === 'per100g'
                    ? 'Standardized per 100g portion'
                    : `${servingsCount} serving · ~${servingWeight}g total`}
                </p>
              </div>

              <div className="inline-flex p-0.5 rounded-xl bg-[#0A0A0A] border border-[#262626]">
                <button
                  type="button"
                  onClick={() => setBasis('serving')}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer ${
                    basis === 'serving' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
                  }`}
                >
                  Per Serving
                </button>
                <button
                  type="button"
                  onClick={() => setBasis('per100g')}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer ${
                    basis === 'per100g' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
                  }`}
                >
                  Per 100g
                </button>
              </div>
            </div>

            {basis === 'serving' && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[12px] text-[#A1A1AA]">Servings</span>
                <div className="flex items-center gap-1.5">
                  {[0.5, 1, 1.5, 2].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setServingsCount(mult)}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border cursor-pointer ${
                        servingsCount === mult
                          ? 'bg-white text-[#0A0A0A] border-white'
                          : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Primary Macro Grid */}
            <div className="grid grid-cols-4 gap-2 pt-1">
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                <span className="text-[10px] text-[#71717A] uppercase block">Calories</span>
                <span className="font-dotted text-[17px] font-bold text-white tabular-nums">
                  {activeProfile.calories ?? '--'}
                </span>
                <span className="text-[10px] text-[#71717A] block">kcal</span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                <span className="text-[10px] text-[#71717A] uppercase block">Protein</span>
                <span className="font-dotted text-[17px] font-bold text-white tabular-nums">
                  {activeProfile.proteinG ?? '--'}g
                </span>
                <span className="text-[10px] text-[#71717A] block">muscle</span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                <span className="text-[10px] text-[#71717A] uppercase block">Carbs</span>
                <span className="font-dotted text-[17px] font-bold text-white tabular-nums">
                  {activeProfile.carbsG ?? '--'}g
                </span>
                <span className="text-[10px] text-[#71717A] block">energy</span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5">
                <span className="text-[10px] text-[#71717A] uppercase block">Fat</span>
                <span className="font-dotted text-[17px] font-bold text-white tabular-nums">
                  {activeProfile.fatG ?? '--'}g
                </span>
                <span className="text-[10px] text-[#71717A] block">lipids</span>
              </div>
            </div>

            {/* Extended Nutrients & Micronutrients */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 pt-2 border-t border-[#262626] text-[12px]">
              <div className="flex justify-between">
                <span className="text-[#71717A]">Fibre</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.fibreG, 'g')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Sugar</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.sugarG, 'g')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Sat Fat</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.saturatedFatG, 'g')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Energy</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.energyKj, ' kJ')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Sodium</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.sodiumMg, ' mg')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Potassium</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.potassiumMg, ' mg')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Calcium</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.calciumMg, ' mg')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Iron</span>
                <span className="font-semibold text-white tabular-nums">
                  {fmt(activeProfile.ironMg, ' mg')}
                </span>
              </div>
            </div>
          </div>

          {/* Ingredients Needed */}
          <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white">
                Ingredients Needed ({recipe.ingredients.length})
              </h3>
              <span className="text-[11.5px] text-[#A1A1AA] tabular-nums">
                For {servingsCount} {servingsCount === 1 ? 'serving' : 'servings'} (~{servingWeight}g)
              </span>
            </div>
            <ul className="divide-y divide-[#262626]">
              {recipe.ingredients.map((ing, i) => (
                <li
                  key={`${ing.refId}-${i}`}
                  className="py-2.5 flex items-center justify-between gap-3 text-[13px]"
                >
                  <span className="text-white font-medium">{ing.name}</span>
                  <span className="text-[#A1A1AA] text-[12px] shrink-0 tabular-nums text-right">
                    {servingsCount === 1
                      ? `${ing.quantityText} (${Math.round(ing.grams)}g)`
                      : `${servingsCount}x ${ing.quantityText} (${Math.round(ing.grams * servingsCount)}g)`}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Way to Make the Recipe */}
          <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white flex items-center gap-1.5">
                <ChefHat size={13} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
                <span>How to Make It</span>
              </h3>
              <span className="text-[11.5px] text-[#A1A1AA] flex items-center gap-1 tabular-nums">
                <Clock size={12} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
                Prep {recipe.prepTimeMin}m · Cook {recipe.cookTimeMin}m
              </span>
            </div>
            <p className="text-[12px] text-[#A1A1AA]">
              Prepared using the {recipe.ingredients.length} listed ingredients above
              {servingsCount !== 1 ? ` (scaled to ${servingsCount}x portions)` : ''}.
            </p>
            <ol className="space-y-2.5">
              {recipe.instructions.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-[13px] text-[#D4D4D8]">
                  <span className="w-5 h-5 rounded-full bg-[#1C1C1E] border border-[#262626] text-[11px] font-bold text-white flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* On-Demand Gemini AI Food Insights for this Recipe */}
          <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white flex items-center gap-1.5">
                <Lightbulb size={13} strokeWidth={1.75} color={SCANNER_ICON_COLOR} />
                <span>AI Food Insights</span>
              </h3>
              {!insights && (
                <button
                  type="button"
                  onClick={handleGetInsights}
                  disabled={loadingInsights}
                  className="px-3 py-1.5 rounded-full bg-white text-[#0A0A0A] text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loadingInsights ? (
                    <>
                      <Loader2 size={12} color={SCANNER_ICON_COLOR} className="animate-spin" />
                      <span>Analysing...</span>
                    </>
                  ) : (
                    <span>Analyze for My Goal</span>
                  )}
                </button>
              )}
            </div>

            {insightsError && (
              <p className="text-[12px] text-[#D4D4D8] bg-[#1C1C1E] border border-[#3F3F46] rounded-xl p-3">
                {insightsError}
              </p>
            )}

            {insights ? (
              <div className="space-y-2.5 text-[12.5px] text-[#D4D4D8] leading-relaxed">
                <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] uppercase tracking-wider font-bold text-white">
                      {insights.eatRecommendation || insights.qualityRating}
                    </span>
                    <span className="text-[11px] text-[#A1A1AA]">{insights.qualityRating}</span>
                  </div>
                  <p className="text-white font-semibold">
                    {insights.calorieSummary ||
                      `${Math.round(scaledPerServing?.calories ?? recipe.perServing.calories ?? 0)} kcal per serving`}
                  </p>
                  <p className="text-[#D4D4D8]">
                    {insights.recommendationReason || insights.overallQuality}
                  </p>
                  {insights.betterAlternative && (
                    <p className="text-white pt-1">
                      <strong>Try Instead:</strong> {insights.betterAlternative}
                    </p>
                  )}
                </div>

                {insights.workoutTimingFit && (
                  <p>
                    <strong className="text-white">Timing:</strong> {insights.workoutTimingFit}
                  </p>
                )}

                {(insights.improvementSuggestions || []).length > 0 && (
                  <p>
                    <strong className="text-white">Meal Tweaks:</strong>{' '}
                    {(insights.improvementSuggestions || []).join(' · ')}
                  </p>
                )}
              </div>
            ) : !loadingInsights && !insightsError ? (
              <p className="text-[12px] text-[#71717A]">
                Tap above to check total calories and whether this recipe supports your {targets.primaryGoalLabel} goal.
              </p>
            ) : null}
          </section>
        </div>
      </div>

      {/* Bottom Sticky Add to Food Log Bar */}
      <div
        className="shrink-0 px-4 pt-3 border-t border-[#262626] bg-[#141414]"
        style={{ paddingBottom: 'calc(0.85rem + var(--safe-bottom))' }}
      >
        <div className="max-w-lg mx-auto space-y-2">
          <div className="flex items-center gap-1.5">
            {(['breakfast', 'lunch', 'dinner', 'snack'] as FoodLogEntry['mealSlot'][]).map(
              (slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setMealSlot(slot)}
                  className={`flex-1 py-1.5 rounded-lg text-[11.5px] font-semibold capitalize border cursor-pointer ${
                    mealSlot === slot
                      ? 'bg-white text-[#0A0A0A] border-white'
                      : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA]'
                  }`}
                >
                  {slot}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            disabled={isLogging}
            onClick={handleLogMeal}
            className="w-full h-11 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            {loggedSuccess ? (
              <>
                <Check size={16} strokeWidth={2.2} color={SCANNER_ICON_COLOR} />
                <span>Added to Today&apos;s Food Log</span>
              </>
            ) : isLogging ? (
              <>
                <Loader2 size={15} color={SCANNER_ICON_COLOR} className="animate-spin" />
                <span>Logging Meal...</span>
              </>
            ) : (
              <>
                <Plus size={16} strokeWidth={2} color={SCANNER_ICON_COLOR} />
                <span className="inline-flex items-center gap-1">
                  Add to My Food Log · <Flame size={13} color={SCANNER_ICON_COLOR} />{' '}
                  {Math.round(scaledPerServing?.calories ?? recipe.perServing.calories ?? 0)} kcal
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
