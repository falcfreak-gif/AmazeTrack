import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Barcode,
  FileText,
  ChefHat,
  History,
  Flame,
  Trash2,
  ChevronDown,
  ChevronUp,
  ScanLine,
  Check,
  Search,
} from 'lucide-react';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { FoodCameraScanner } from '@/src/components/nutrition/FoodCameraScanner';
import { BarcodeScannerPanel } from '@/src/components/nutrition/BarcodeScannerPanel';
import { NutritionLabelScanner } from '@/src/components/nutrition/NutritionLabelScanner';
import { NutritionAnalysisDashboard } from '@/src/components/nutrition/NutritionAnalysisDashboard';
import { HealthyRecipesSection } from '@/src/components/nutrition/HealthyRecipesSection';
import { RecipeDetailModal } from '@/src/components/nutrition/RecipeDetailModal';
import { HEALTHY_RECIPES } from '@/src/data/healthyRecipes';
import { computeDailyNutritionTargets } from '@/src/data/nutritionReferenceDb';
import {
  deleteFoodLogEntry,
  deleteFoodScanRecord,
  flushOfflineNutritionQueue,
  getCachedUserNutritionProfile,
  getNutritionDayKey,
  getPendingOfflineFoodLogs,
  getPendingOfflineFoodScans,
  loadUserNutritionTargets,
  saveFoodScanRecord,
  subscribeToDailyFoodLog,
  subscribeToFavoriteRecipeIds,
  subscribeToFoodScans,
  toggleFavoriteRecipe,
} from '@/src/services/nutritionService';
import { auth } from '@/src/firebase/config';
import type {
  DailyNutritionTargets,
  FoodLogEntry,
  FoodScanAnalysis,
  HealthyRecipe,
  ScanMethod,
} from '@/src/types/nutrition';

type HubView = 'scanner' | 'recipes';
type ScanMode = 'camera' | 'barcode' | 'label';

const SCANNER_ICON_COLOR = '#B44D20';

const SCAN_MODES: {
  id: ScanMode;
  title: string;
  subtitle: string;
  icon: typeof Camera;
}[] = [
  {
    id: 'camera',
    title: 'Scan Food',
    subtitle: 'Gemini Vision',
    icon: Camera,
  },
  {
    id: 'barcode',
    title: 'Barcode',
    subtitle: 'Open Food Facts',
    icon: Barcode,
  },
  {
    id: 'label',
    title: 'Food Label',
    subtitle: 'Nutrition OCR',
    icon: FileText,
  },
];

export function FoodScanner() {
  const uid = auth.currentUser?.uid;
  const todayKey = useMemo(() => getNutritionDayKey(), []);

  const [hubView, setHubView] = useState<HubView>('scanner');
  const [scanMode, setScanMode] = useState<ScanMode>('camera');
  const [activeAnalysis, setActiveAnalysis] = useState<FoodScanAnalysis | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<HealthyRecipe | null>(null);

  const [targets, setTargets] = useState<DailyNutritionTargets>(() =>
    computeDailyNutritionTargets(getCachedUserNutritionProfile())
  );
  const [remoteScans, setRemoteScans] = useState<FoodScanAnalysis[]>([]);
  const [remoteLogs, setRemoteLogs] = useState<FoodLogEntry[]>([]);
  const [offlineScans, setOfflineScans] = useState<FoodScanAnalysis[]>(() =>
    getPendingOfflineFoodScans()
  );
  const [offlineLogs, setOfflineLogs] = useState<FoodLogEntry[]>(() =>
    getPendingOfflineFoodLogs()
  );
  const [favoriteRecipeIds, setFavoriteRecipeIds] = useState<Set<string>>(new Set());

  const [showTodayMeals, setShowTodayMeals] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | ScanMethod>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const refreshLocalQueues = useCallback(() => {
    setOfflineScans(getPendingOfflineFoodScans());
    setOfflineLogs(getPendingOfflineFoodLogs());
  }, []);

  useEffect(() => {
    const syncWhenOnline = async () => {
      if (uid) {
        const synced = await flushOfflineNutritionQueue(uid);
        if (synced > 0) {
          showToast(`Synced ${synced} queued nutrition item${synced === 1 ? '' : 's'}.`);
        }
      }
      refreshLocalQueues();
    };

    window.addEventListener('online', syncWhenOnline);
    window.addEventListener('amazetrack_offline_nutrition_updated', refreshLocalQueues);

    if (navigator.onLine && uid) {
      flushOfflineNutritionQueue(uid).then((synced) => {
        if (synced > 0) {
          showToast(`Synced ${synced} queued nutrition item${synced === 1 ? '' : 's'}.`);
        }
        refreshLocalQueues();
      });
    }

    return () => {
      window.removeEventListener('online', syncWhenOnline);
      window.removeEventListener('amazetrack_offline_nutrition_updated', refreshLocalQueues);
    };
  }, [uid, refreshLocalQueues]);

  useEffect(() => {
    let mounted = true;
    loadUserNutritionTargets(uid).then((resolved) => {
      if (mounted) setTargets(resolved);
    });
    const onProfileUpdated = () => {
      loadUserNutritionTargets(uid).then((resolved) => {
        if (mounted) setTargets(resolved);
      });
    };
    window.addEventListener('run8_profile_updated', onProfileUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('run8_profile_updated', onProfileUpdated);
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const unsubScans = subscribeToFoodScans(uid, setRemoteScans);
    const unsubLogs = subscribeToDailyFoodLog(uid, setRemoteLogs);
    const unsubFavs = subscribeToFavoriteRecipeIds(uid, setFavoriteRecipeIds);
    return () => {
      unsubScans();
      unsubLogs();
      unsubFavs();
    };
  }, [uid]);

  const foodScans = useMemo(() => {
    const map = new Map<string, FoodScanAnalysis>();
    for (const s of offlineScans) map.set(s.id, s);
    for (const s of remoteScans) {
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [offlineScans, remoteScans]);

  const allFoodLogs = useMemo(() => {
    const map = new Map<string, FoodLogEntry>();
    for (const l of offlineLogs) map.set(l.id, l);
    for (const l of remoteLogs) {
      if (!map.has(l.id)) map.set(l.id, l);
    }
    return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [offlineLogs, remoteLogs]);

  const todayLogs = useMemo(
    () => allFoodLogs.filter((entry) => entry.dayKey === todayKey),
    [allFoodLogs, todayKey]
  );

  const todayTotals = useMemo(() => {
    return todayLogs.reduce(
      (acc, item) => ({
        calories: acc.calories + (item.calories || 0),
        proteinG: Number((acc.proteinG + (item.proteinG || 0)).toFixed(1)),
        carbsG: Number((acc.carbsG + (item.carbsG || 0)).toFixed(1)),
        fatG: Number((acc.fatG + (item.fatG || 0)).toFixed(1)),
        fibreG: Number((acc.fibreG + (item.fibreG || 0)).toFixed(1)),
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 }
    );
  }, [todayLogs]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return foodScans.filter((scan) => {
      if (historyFilter !== 'all' && scan.scanMethod !== historyFilter) return false;
      if (q) {
        const text = `${scan.foodName} ${scan.category} ${scan.brand || ''} ${
          scan.barcode || ''
        }`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [foodScans, historyFilter, historySearch]);

  const handleScanResolved = (analysis: FoodScanAnalysis) => {
    setActiveAnalysis(analysis);
    saveFoodScanRecord(analysis).catch(() => {});
  };

  const handleUpdateAnalysis = (updated: FoodScanAnalysis) => {
    setActiveAnalysis(updated);
    saveFoodScanRecord(updated).catch(() => {});
  };

  const handleToggleFavorite = async (recipe: HealthyRecipe) => {
    const currentlyFav = favoriteRecipeIds.has(recipe.id);
    setFavoriteRecipeIds((prev) => {
      const next = new Set(prev);
      if (currentlyFav) next.delete(recipe.id);
      else next.add(recipe.id);
      return next;
    });
    try {
      await toggleFavoriteRecipe(recipe, currentlyFav);
    } catch {
      setFavoriteRecipeIds((prev) => {
        const next = new Set(prev);
        if (currentlyFav) next.add(recipe.id);
        else next.delete(recipe.id);
        return next;
      });
    }
  };

  const calProgressPct = Math.min(
    100,
    Math.round((todayTotals.calories / Math.max(1, targets.calorieTarget)) * 100)
  );
  const protProgressPct = Math.min(
    100,
    Math.round((todayTotals.proteinG / Math.max(1, targets.proteinTargetG)) * 100)
  );
  const fibreProgressPct = Math.min(
    100,
    Math.round((todayTotals.fibreG / Math.max(1, targets.fibreTargetG)) * 100)
  );

  return (
    <div className="min-h-full bg-[#0A0A0A] text-white flex flex-col">
      <TopAppBar title="Food Scanner" />

      <div
        className={`px-4 sm:px-6 pt-3 pb-24 w-full mx-auto space-y-3.5 ${
          hubView === 'recipes' ? 'max-w-5xl' : 'max-w-3xl'
        }`}
      >
        {toastMsg && (
          <div className="rounded-xl bg-[#141414] border border-[#3F3F46] px-3.5 py-2.5 text-[12.5px] text-white font-medium flex items-center gap-2">
            <Check size={14} color={SCANNER_ICON_COLOR} className="shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Primary Section Switcher: Scanner / Recipes */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#141414] border border-[#262626]">
          <button
            type="button"
            onClick={() => setHubView('scanner')}
            className={`py-2.5 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              hubView === 'scanner'
                ? 'bg-white text-[#0A0A0A]'
                : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <ScanLine size={15} color={SCANNER_ICON_COLOR} />
            <span>Scanner</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAnalysis(null);
              setHubView('recipes');
            }}
            className={`py-2.5 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              hubView === 'recipes'
                ? 'bg-white text-[#0A0A0A]'
                : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <ChefHat size={15} color={SCANNER_ICON_COLOR} />
            <span>Recipes ({HEALTHY_RECIPES.length})</span>
          </button>
        </div>

        {/* VIEW 1: SCANNER HUB OR ACTIVE NUTRITION REPORT */}
        {hubView === 'scanner' && (
          <>
            {activeAnalysis ? (
              <NutritionAnalysisDashboard
                analysis={activeAnalysis}
                targets={targets}
                onBack={() => setActiveAnalysis(null)}
                onUpdateAnalysis={handleUpdateAnalysis}
                onLoggedToDaily={(foodName) =>
                  showToast(`Added ${foodName} to today's nutrition intake.`)
                }
                onSavedHistory={(foodName) => showToast(`Saved ${foodName} to scan history.`)}
              />
            ) : (
              <div className="space-y-3.5">
                {/* Compact Daily Nutrition Summary */}
                <section className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-dotted text-[24px] font-bold text-white leading-none tabular-nums">
                        {todayTotals.calories}
                      </span>
                      <span className="text-[12px] text-[#A1A1AA] font-medium tabular-nums">
                        / {targets.calorieTarget} kcal
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowTodayMeals((v) => !v)}
                      className="text-[11.5px] text-white font-semibold inline-flex items-center gap-1 cursor-pointer px-2.5 py-1 rounded-full bg-[#1C1C1E] border border-[#262626]"
                    >
                      <span>
                        {todayTotals.proteinG}g P · {todayLogs.length}{' '}
                        {todayLogs.length === 1 ? 'meal' : 'meals'}
                      </span>
                      {showTodayMeals ? (
                        <ChevronUp size={13} color={SCANNER_ICON_COLOR} />
                      ) : (
                        <ChevronDown size={13} color={SCANNER_ICON_COLOR} />
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-[#A1A1AA] tabular-nums">
                        <span>Calories</span>
                        <span className="text-white font-semibold">{calProgressPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1C1C1E] overflow-hidden">
                        <div
                          className="h-full bg-white rounded-full transition-all duration-300"
                          style={{ width: `${calProgressPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-[#A1A1AA] tabular-nums">
                        <span>Protein</span>
                        <span className="text-white font-semibold">
                          {todayTotals.proteinG}/{targets.proteinTargetG}g
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1C1C1E] overflow-hidden">
                        <div
                          className="h-full bg-white rounded-full transition-all duration-300"
                          style={{ width: `${protProgressPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-[#A1A1AA] tabular-nums">
                        <span>Fibre</span>
                        <span className="text-white font-semibold">
                          {todayTotals.fibreG}/{targets.fibreTargetG}g
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1C1C1E] overflow-hidden">
                        <div
                          className="h-full bg-white rounded-full transition-all duration-300"
                          style={{ width: `${fibreProgressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {showTodayMeals && (
                    <div className="pt-2 border-t border-[#262626] space-y-2">
                      {todayLogs.length === 0 ? (
                        <p className="text-[12px] text-[#71717A] py-1">
                          No meals logged today yet. Scan a meal, barcode, or nutrition label.
                        </p>
                      ) : (
                        todayLogs.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#0A0A0A] border border-[#262626] px-3 py-2 text-[12px]"
                          >
                            <div className="min-w-0">
                              <div className="text-white font-semibold truncate">
                                {entry.foodName}
                              </div>
                              <div className="text-[11px] text-[#71717A] capitalize">
                                {entry.mealSlot} · {entry.calories} kcal · {entry.proteinG}g P
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove ${entry.foodName}`}
                              onClick={() => deleteFoodLogEntry(entry.id)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#1C1C1E]"
                            >
                              <Trash2 size={14} color={SCANNER_ICON_COLOR} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </section>

                {/* Minimal 3-Mode Selector */}
                <section className="grid grid-cols-3 gap-2">
                  {SCAN_MODES.map((mode) => {
                    const Icon = mode.icon;
                    const active = scanMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setScanMode(mode.id)}
                        className={`rounded-2xl p-2.5 text-left border transition-colors cursor-pointer flex items-center gap-2.5 ${
                          active
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] border-[#262626] text-white hover:border-[#3F3F46]'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            active ? 'bg-[#0A0A0A]' : 'bg-[#1C1C1E]'
                          }`}
                        >
                          <Icon size={16} strokeWidth={1.8} color={SCANNER_ICON_COLOR} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[12px] font-bold leading-tight truncate">
                            {mode.title}
                          </div>
                          <div
                            className={`text-[10px] mt-0.5 leading-tight truncate ${
                              active ? 'text-[#52525B]' : 'text-[#A1A1AA]'
                            }`}
                          >
                            {mode.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </section>

                {/* Primary Large Scanner Canvas */}
                {scanMode === 'camera' && (
                  <FoodCameraScanner targets={targets} onAnalysisComplete={handleScanResolved} />
                )}

                {scanMode === 'barcode' && (
                  <BarcodeScannerPanel targets={targets} onProductResolved={handleScanResolved} />
                )}

                {scanMode === 'label' && (
                  <NutritionLabelScanner targets={targets} onLabelConfirmed={handleScanResolved} />
                )}

                {/* Scan History Directly Below Scanner */}
                <section className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <History size={15} color={SCANNER_ICON_COLOR} />
                      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white">
                        Scan History
                      </h3>
                    </div>
                    <span className="text-[11.5px] text-[#A1A1AA] font-medium tabular-nums">
                      {foodScans.length} {foodScans.length === 1 ? 'scan' : 'scans'}
                    </span>
                  </div>

                  <div className="relative">
                    <Search
                      size={15}
                      color={SCANNER_ICON_COLOR}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search scanned foods, barcodes, or brands..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {(
                      [
                        { id: 'all', label: 'All Scans' },
                        { id: 'camera', label: 'Food Photo' },
                        { id: 'barcode', label: 'Barcode' },
                        { id: 'label', label: 'Nutrition Label' },
                        { id: 'manual', label: 'Manual' },
                      ] as { id: 'all' | ScanMethod; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setHistoryFilter(tab.id)}
                        className={`h-8 px-3 rounded-full text-[11.5px] font-semibold border shrink-0 whitespace-nowrap cursor-pointer ${
                          historyFilter === tab.id
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {filteredHistory.length === 0 ? (
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-6 text-center space-y-1.5">
                      <History size={22} color={SCANNER_ICON_COLOR} className="mx-auto" />
                      <p className="text-[13.5px] font-semibold text-white">No saved scans yet</p>
                      <p className="text-[12px] text-[#71717A]">
                        Scan food, a barcode, or a nutrition label above to build your scan history here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredHistory.map((scan) => (
                        <div
                          key={scan.id}
                          className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveAnalysis(scan)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {scan.imageDataUrl && (
                              <img
                                src={scan.imageDataUrl}
                                alt={scan.foodName}
                                className="w-12 h-12 rounded-xl object-cover border border-[#262626] shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-white truncate">
                                {scan.foodName}
                              </div>
                              <div className="text-[11px] text-[#A1A1AA] truncate">
                                {scan.sourceLabel} · {scan.portionSizeLabel}
                              </div>
                              <div className="text-[11px] text-[#71717A] tabular-nums mt-0.5 flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-white font-semibold">
                                  <Flame size={12} color={SCANNER_ICON_COLOR} />
                                  {scan.perServing?.calories ?? scan.per100g?.calories ?? '--'} kcal
                                </span>
                                <span>
                                  {scan.perServing?.proteinG ?? scan.per100g?.proteinG ?? '--'}g protein
                                </span>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            aria-label={`Delete scan ${scan.foodName}`}
                            onClick={() => deleteFoodScanRecord(scan.id)}
                            className="w-9 h-9 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 size={14} color={SCANNER_ICON_COLOR} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}

        {/* VIEW 2: HEALTHY PROTEIN-RICH RECIPES */}
        {hubView === 'recipes' && (
          <HealthyRecipesSection
            targets={targets}
            caloriesLogged={todayTotals.calories}
            proteinLoggedG={todayTotals.proteinG}
            favoriteRecipeIds={favoriteRecipeIds}
            recentScanNames={foodScans.slice(0, 5).map((s) => s.foodName)}
            onSelectRecipe={setSelectedRecipe}
            onToggleFavorite={handleToggleFavorite}
          />
        )}
      </div>

      <RecipeDetailModal
        recipe={selectedRecipe}
        isFavorite={selectedRecipe ? favoriteRecipeIds.has(selectedRecipe.id) : false}
        targets={targets}
        onClose={() => setSelectedRecipe(null)}
        onToggleFavorite={handleToggleFavorite}
        onLoggedToDaily={(recipeName) =>
          showToast(`Logged ${recipeName} to today's nutrition intake.`)
        }
      />
    </div>
  );
}
