import React, { useMemo, useState } from 'react';
import {
  Search,
  Star,
  SlidersHorizontal,
  Loader2,
  ChefHat,
} from 'lucide-react';
import { HEALTHY_RECIPES, RECIPE_CATEGORIES, getRecipeById } from '@/src/data/healthyRecipes';
import { RecipeVisual } from './RecipeVisual';
import { fetchAiRecipeRecommendations } from '@/src/services/nutritionService';
import type {
  AiRecipeRecommendation,
  DailyNutritionTargets,
  HealthyRecipe,
  RecipeCategory,
} from '@/src/types/nutrition';

const SCANNER_ICON_COLOR = '#B44D20';

interface HealthyRecipesSectionProps {
  targets: DailyNutritionTargets;
  caloriesLogged: number;
  proteinLoggedG: number;
  favoriteRecipeIds: Set<string>;
  recentScanNames: string[];
  onSelectRecipe: (recipe: HealthyRecipe) => void;
  onToggleFavorite: (recipe: HealthyRecipe) => void;
}

type SortOption = 'protein_desc' | 'calories_asc' | 'quickest' | 'fibre_desc';

export const HealthyRecipesSection: React.FC<HealthyRecipesSectionProps> = ({
  targets,
  caloriesLogged,
  proteinLoggedG,
  favoriteRecipeIds,
  recentScanNames,
  onSelectRecipe,
  onToggleFavorite,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | RecipeCategory>('All');
  const [proteinFilter, setProteinFilter] = useState<'all' | '20' | '30'>('all');
  const [calorieFilter, setCalorieFilter] = useState<'all' | 'under350' | '350to550' | '550plus'>('all');
  const [maxPrepTime, setMaxPrepTime] = useState<'all' | '15' | '25'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('protein_desc');
  const [showFilters, setShowFilters] = useState(false);

  // AI Recipe Recommendations
  const [ingredientsPrompt, setIngredientsPrompt] = useState('');
  const [aiPicks, setAiPicks] = useState<AiRecipeRecommendation[]>([]);
  const [loadingAiPicks, setLoadingAiPicks] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = HEALTHY_RECIPES.filter((r) => {
      if (favoritesOnly && !favoriteRecipeIds.has(r.id)) return false;
      if (selectedCategory !== 'All' && !r.categories.includes(selectedCategory)) return false;

      const kcal = r.perServing.calories ?? 0;
      const prot = r.perServing.proteinG ?? 0;
      const totalMin = r.prepTimeMin + r.cookTimeMin;

      if (proteinFilter === '20' && prot < 20) return false;
      if (proteinFilter === '30' && prot < 30) return false;

      if (calorieFilter === 'under350' && kcal > 350) return false;
      if (calorieFilter === '350to550' && (kcal < 350 || kcal > 550)) return false;
      if (calorieFilter === '550plus' && kcal < 550) return false;

      if (maxPrepTime === '15' && totalMin > 15) return false;
      if (maxPrepTime === '25' && totalMin > 25) return false;

      if (q) {
        const hay = `${r.name} ${r.cuisine} ${r.description} ${r.ingredients
          .map((i) => i.name)
          .join(' ')} ${r.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'protein_desc') {
        return (b.perServing.proteinG ?? 0) - (a.perServing.proteinG ?? 0);
      }
      if (sortBy === 'calories_asc') {
        return (a.perServing.calories ?? 0) - (b.perServing.calories ?? 0);
      }
      if (sortBy === 'fibre_desc') {
        return (b.perServing.fibreG ?? 0) - (a.perServing.fibreG ?? 0);
      }
      return a.prepTimeMin + a.cookTimeMin - (b.prepTimeMin + b.cookTimeMin);
    });
  }, [
    searchQuery,
    selectedCategory,
    proteinFilter,
    calorieFilter,
    maxPrepTime,
    favoritesOnly,
    favoriteRecipeIds,
    sortBy,
  ]);

  const handleGetAiRecommendations = async () => {
    setLoadingAiPicks(true);
    setAiError(null);
    try {
      const picks = await fetchAiRecipeRecommendations({
        recipes: HEALTHY_RECIPES,
        targets,
        caloriesLogged,
        proteinLoggedG,
        dietaryFilter:
          selectedCategory === 'Vegetarian'
            ? 'veg'
            : selectedCategory === 'Non-Vegetarian'
            ? 'non_veg'
            : 'all',
        availableIngredients: ingredientsPrompt,
        recentScans: recentScanNames,
      });
      setAiPicks(picks);
    } catch (err: any) {
      setAiError(
        err?.requiresApiKey
          ? 'GEMINI_API_KEY is not configured in environment secrets. Browse our 108 verified recipes below.'
          : err?.message || 'Unable to generate AI recommendations right now.'
      );
    } finally {
      setLoadingAiPicks(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* AI Recipe Recommendations Card */}
      <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white flex items-center gap-1.5">
              <ChefHat size={14} strokeWidth={1.85} color={SCANNER_ICON_COLOR} />
              <span>AI Recipe Recommendations</span>
            </h3>
            <p className="text-[12px] text-[#A1A1AA] mt-0.5">
              Matched to your {targets.primaryGoalLabel} target (
              {Math.max(0, targets.calorieTarget - caloriesLogged)} kcal &{' '}
              {Math.max(0, targets.proteinTargetG - proteinLoggedG)}g protein left today).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={ingredientsPrompt}
            onChange={(e) => setIngredientsPrompt(e.target.value)}
            placeholder="Optional ingredients at home (e.g. paneer, eggs, oats)"
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
          />
          <button
            type="button"
            disabled={loadingAiPicks}
            onClick={handleGetAiRecommendations}
            className="h-10 px-4 rounded-xl bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[12px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            {loadingAiPicks ? (
              <Loader2 size={14} color={SCANNER_ICON_COLOR} className="animate-spin" />
            ) : (
              <ChefHat size={14} strokeWidth={2} color={SCANNER_ICON_COLOR} />
            )}
            <span>Pick 5 Meals</span>
          </button>
        </div>

        {aiError && (
          <p className="text-[12px] text-[#D4D4D8] bg-[#1C1C1E] border border-[#3F3F46] rounded-xl p-2.5">
            {aiError}
          </p>
        )}

        {aiPicks.length > 0 && (
          <div className="space-y-2 pt-1">
            {aiPicks.map((pick) => {
              const recipe = getRecipeById(pick.recipeId);
              if (!recipe) return null;
              return (
                <button
                  key={pick.recipeId}
                  type="button"
                  onClick={() => onSelectRecipe(recipe)}
                  className="w-full p-3 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-white/40 text-left flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 border border-[#262626]">
                    <RecipeVisual recipe={recipe} className="w-full h-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-white truncate">
                      {recipe.name}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA] line-clamp-1 mt-0.5">
                      {pick.bestTiming} · {recipe.perServing.calories} kcal ·{' '}
                      {recipe.perServing.proteinG}g protein
                    </div>
                    <div className="text-[11px] text-[#D4D4D8] line-clamp-1 mt-0.5">
                      {pick.reason}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Search + Filter Toggle Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            size={15}
            color={SCANNER_ICON_COLOR}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${HEALTHY_RECIPES.length} healthy recipes or ingredients...`}
            className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#141414] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setFavoritesOnly((v) => !v)}
          aria-label="Toggle saved favorite recipes"
          className={`h-11 px-3.5 rounded-xl border flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer transition-colors ${
            favoritesOnly
              ? 'bg-white text-[#0A0A0A] border-white'
              : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
          }`}
        >
          <Star
            size={14}
            color={SCANNER_ICON_COLOR}
            fill={favoritesOnly ? SCANNER_ICON_COLOR : 'none'}
          />
          <span>{favoriteRecipeIds.size}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Toggle advanced nutrition filters"
          className={`h-11 px-3.5 rounded-xl border flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer transition-colors ${
            showFilters
              ? 'bg-white text-[#0A0A0A] border-white'
              : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
          }`}
        >
          <SlidersHorizontal size={14} color={SCANNER_ICON_COLOR} />
        </button>
      </div>

      {/* Category Pills (14 Categories + All) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('All')}
          className={`h-8 px-3 rounded-full text-[11.5px] font-semibold border shrink-0 whitespace-nowrap cursor-pointer ${
            selectedCategory === 'All'
              ? 'bg-white text-[#0A0A0A] border-white'
              : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
          }`}
        >
          All ({HEALTHY_RECIPES.length})
        </button>
        {RECIPE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`h-8 px-3 rounded-full text-[11.5px] font-semibold border shrink-0 whitespace-nowrap cursor-pointer ${
              selectedCategory === cat
                ? 'bg-white text-[#0A0A0A] border-white'
                : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Expandable Macro & Time Filters */}
      {showFilters && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5 space-y-3 text-[11.5px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#A1A1AA] font-semibold">Protein</span>
            <div className="flex gap-1">
              {[
                { id: 'all', label: 'Any' },
                { id: '20', label: '20g+' },
                { id: '30', label: '30g+' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProteinFilter(opt.id as any)}
                  className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                    proteinFilter === opt.id
                      ? 'bg-white text-[#0A0A0A] border-white font-semibold'
                      : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#A1A1AA] font-semibold">Calories</span>
            <div className="flex gap-1">
              {[
                { id: 'all', label: 'Any' },
                { id: 'under350', label: '<350' },
                { id: '350to550', label: '350-550' },
                { id: '550plus', label: '550+' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCalorieFilter(opt.id as any)}
                  className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                    calorieFilter === opt.id
                      ? 'bg-white text-[#0A0A0A] border-white font-semibold'
                      : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#A1A1AA] font-semibold">Prep & Sort</span>
            <div className="flex gap-1 flex-wrap">
              {[
                { id: 'all', label: 'Any Time' },
                { id: '15', label: '≤15m' },
                { id: '25', label: '≤25m' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMaxPrepTime(opt.id as any)}
                  className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                    maxPrepTime === opt.id
                      ? 'bg-white text-[#0A0A0A] border-white font-semibold'
                      : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-2.5 py-1 rounded-lg bg-[#1C1C1E] border border-[#262626] text-white text-[11.5px]"
              >
                <option value="protein_desc">Highest Protein</option>
                <option value="calories_asc">Lowest Calories</option>
                <option value="fibre_desc">Highest Fibre</option>
                <option value="quickest">Quickest Prep</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Results Header */}
      <div className="flex items-center justify-between px-1 text-[12px] text-[#71717A]">
        <span>
          Showing <strong className="text-white">{filteredRecipes.length}</strong> protein- &amp;
          diet-verified recipes
        </span>
        <span>USDA &amp; IFCT grounded</span>
      </div>

      {/* Recipe Grid */}
      {filteredRecipes.length === 0 ? (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-8 text-center space-y-2">
          <ChefHat size={24} color={SCANNER_ICON_COLOR} className="mx-auto" />
          <p className="text-[14px] font-semibold text-white">No matching recipes</p>
          <p className="text-[12px] text-[#71717A]">
            Try clearing your search or switching recipe filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3.5 gap-y-5 sm:gap-x-4 sm:gap-y-6">
          {filteredRecipes.map((recipe) => {
            const isFav = favoriteRecipeIds.has(recipe.id);
            const totalTime = recipe.prepTimeMin + recipe.cookTimeMin;
            return (
              <article key={recipe.id} className="group flex flex-col">
                <div className="relative aspect-square rounded-2xl overflow-hidden bg-[#141414]">
                  <button
                    type="button"
                    onClick={() => onSelectRecipe(recipe)}
                    aria-label={`Open ${recipe.name}`}
                    className="w-full h-full block cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <RecipeVisual
                      recipe={recipe}
                      className="w-full h-full transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(recipe)}
                    aria-label={isFav ? 'Remove from favorites' : 'Save favorite'}
                    className="absolute top-1 right-1 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-full bg-white/95 shadow-sm flex items-center justify-center transition-transform active:scale-90">
                      <Star
                        size={14}
                        strokeWidth={2}
                        color={SCANNER_ICON_COLOR}
                        fill={isFav ? SCANNER_ICON_COLOR : 'none'}
                      />
                    </span>
                  </button>

                  <div className="pointer-events-none absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-1.5">
                    <span className="px-2.5 py-1 rounded-full bg-[#141414]/90 backdrop-blur-sm text-white text-[11px] font-semibold tabular-nums whitespace-nowrap">
                      {totalTime} min
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-[#141414]/90 backdrop-blur-sm text-white text-[11px] font-semibold tabular-nums whitespace-nowrap">
                      {recipe.perServing.calories} kcal
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectRecipe(recipe)}
                  className="pt-2.5 px-0.5 text-left cursor-pointer focus:outline-none"
                >
                  <h4 className="text-[14px] sm:text-[14.5px] font-medium text-white leading-snug line-clamp-2">
                    {recipe.name}
                  </h4>
                  <p className="text-[11px] text-[#A1A1AA] tabular-nums mt-0.5 truncate">
                    {recipe.perServing.proteinG}g protein · {recipe.perServing.carbsG}g carbs ·{' '}
                    {recipe.perServing.fatG}g fat
                  </p>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
