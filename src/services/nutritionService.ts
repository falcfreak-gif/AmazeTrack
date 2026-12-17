import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { computeDailyNutritionTargets } from '@/src/data/nutritionReferenceDb';
import type {
  AiRecipeRecommendation,
  DailyNutritionTargets,
  FoodAiInsights,
  FoodLogEntry,
  FoodScanAnalysis,
  HealthyRecipe,
  LabelOcrExtraction,
  NutrientProfile,
} from '@/src/types/nutrition';
import type { UserProfile, WorkoutGoalCategory } from '@/src/types/user';

const OFF_BARCODE_CACHE_KEY = 'amaze_off_barcode_cache_v1';
const OFFLINE_SCANS_QUEUE_KEY = 'amaze_offline_food_scans_v1';
const OFFLINE_LOGS_QUEUE_KEY = 'amaze_offline_food_logs_v1';

export function getNutritionDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCachedUserNutritionProfile(): Partial<UserProfile> {
  try {
    const rawCats = localStorage.getItem('rt_user_workout_categories');
    let workoutCategories: WorkoutGoalCategory[] | undefined;
    if (rawCats) {
      const parsed = JSON.parse(rawCats);
      if (Array.isArray(parsed) && parsed.length > 0) workoutCategories = parsed;
    }
    return {
      age: Number(localStorage.getItem('rt_user_age')) || 26,
      height: Number(localStorage.getItem('rt_user_height')) || 172,
      weight: Number(localStorage.getItem('rt_user_weight')) || 68,
      weeklyGoalKm: Number(localStorage.getItem('rt_user_weekly_goal')) || 15,
      weeklyWorkoutsTarget: Number(localStorage.getItem('rt_user_weekly_workouts')) || 4,
      workoutCategories,
      primaryGoal: workoutCategories?.[0],
    };
  } catch {
    return {};
  }
}

export async function loadUserNutritionTargets(uid?: string): Promise<DailyNutritionTargets> {
  const cached = getCachedUserNutritionProfile();
  if (!uid) {
    return computeDailyNutritionTargets(cached);
  }
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as Partial<UserProfile>;
      return computeDailyNutritionTargets({ ...cached, ...data });
    }
  } catch {
    // Fallback to cached profile if offline
  }
  return computeDailyNutritionTargets(cached);
}

async function parseApiJson(res: Response): Promise<any> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message =
      body?.error || `Request failed (${res.status} ${res.statusText || 'Error'})`;
    const err: any = new Error(message);
    err.status = res.status;
    err.code = body?.code;
    err.requiresApiKey = Boolean(body?.requiresApiKey);
    throw err;
  }
  return body;
}

function isNetworkFailure(err: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = String(err?.message || '');
  return err?.name === 'TypeError' || /failed to fetch|networkerror|network request/i.test(msg);
}

export async function analyzeFoodPhoto(params: {
  imageDataUrl: string;
  mealHint?: string;
  overrideWeightGrams?: number | null;
  targets: DailyNutritionTargets;
}): Promise<FoodScanAnalysis> {
  const res = await fetch('/api/food/analyze-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: params.imageDataUrl,
      mealHint: params.mealHint || '',
      overrideWeightGrams: params.overrideWeightGrams || undefined,
      userGoal: params.targets.primaryGoalLabel,
      dailyCalorieTarget: params.targets.calorieTarget,
      dailyProteinTargetG: params.targets.proteinTargetG,
      includeInsights: false,
    }),
  });
  const data = await parseApiJson(res);
  return {
    ...data.analysis,
    imageDataUrl: params.imageDataUrl,
  };
}

export async function extractNutritionLabelOcr(params: {
  imageDataUrl: string;
  targets: DailyNutritionTargets;
}): Promise<{
  extraction: LabelOcrExtraction;
  aiInsights: FoodAiInsights | null;
}> {
  const res = await fetch('/api/food/ocr-label', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: params.imageDataUrl,
      userGoal: params.targets.primaryGoalLabel,
      dailyCalorieTarget: params.targets.calorieTarget,
      dailyProteinTargetG: params.targets.proteinTargetG,
      includeInsights: false,
    }),
  });
  const data = await parseApiJson(res);
  return {
    extraction: data.extraction,
    aiInsights: data.aiInsights || null,
  };
}

export async function generateFoodAiInsights(params: {
  foodName: string;
  category?: string;
  portionSizeLabel?: string;
  estimatedWeightGrams?: number | null;
  perServing: NutrientProfile | null;
  per100g: NutrientProfile | null;
  ingredientsText?: string | null;
  targets: DailyNutritionTargets;
}): Promise<FoodAiInsights> {
  const res = await fetch('/api/food/insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      foodName: params.foodName,
      category: params.category,
      portionSizeLabel: params.portionSizeLabel,
      estimatedWeightGrams: params.estimatedWeightGrams,
      perServing: params.perServing,
      per100g: params.per100g,
      ingredientsText: params.ingredientsText,
      userGoal: params.targets.primaryGoalLabel,
      dailyCalorieTarget: params.targets.calorieTarget,
      dailyProteinTargetG: params.targets.proteinTargetG,
    }),
  });
  const data = await parseApiJson(res);
  return data.aiInsights;
}

export interface OpenFoodFactsProduct {
  barcode: string;
  foodName: string;
  brand: string | null;
  productImage: string | null;
  portionSizeLabel: string;
  estimatedWeightGrams: number;
  per100g: NutrientProfile | null;
  perServing: NutrientProfile | null;
  ingredientsText: string | null;
  allergens: string[];
  nutriScore: string | null;
  novaGroup: number | null;
  sourceLabel: string;
}

function readBarcodeCache(): Record<string, OpenFoodFactsProduct> {
  try {
    const raw = localStorage.getItem(OFF_BARCODE_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeBarcodeCacheEntry(product: OpenFoodFactsProduct) {
  try {
    const cache = readBarcodeCache();
    cache[product.barcode] = product;
    const keys = Object.keys(cache);
    if (keys.length > 150) {
      delete cache[keys[0]];
    }
    localStorage.setItem(OFF_BARCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota restrictions
  }
}

export function getCachedBarcodeProducts(): OpenFoodFactsProduct[] {
  return Object.values(readBarcodeCache());
}

export async function lookupOpenFoodFactsBarcode(
  barcode: string
): Promise<OpenFoodFactsProduct> {
  const clean = barcode.replace(/[^0-9]/g, '');
  const cache = readBarcodeCache();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cache[clean]) {
      return {
        ...cache[clean],
        sourceLabel: 'Open Food Facts (Offline Cache)',
      };
    }
    throw new Error(
      `Offline: barcode ${clean} is not cached locally yet. Use Scan Label (offline OCR) or enter nutrition manually below.`
    );
  }

  try {
    const res = await fetch(`/api/food/barcode/${encodeURIComponent(clean)}`);
    const data = await parseApiJson(res);
    if (data.product) {
      writeBarcodeCacheEntry(data.product);
    }
    return data.product;
  } catch (err: any) {
    if (cache[clean] && isNetworkFailure(err)) {
      return {
        ...cache[clean],
        sourceLabel: 'Open Food Facts (Offline Cache)',
      };
    }
    throw err;
  }
}

export async function searchOpenFoodFactsProducts(
  queryStr: string
): Promise<OpenFoodFactsProduct[]> {
  const q = queryStr.trim().toLowerCase();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getCachedBarcodeProducts()
      .filter((p) => `${p.foodName} ${p.brand || ''} ${p.barcode}`.toLowerCase().includes(q))
      .slice(0, 12);
  }

  try {
    const res = await fetch(`/api/food/search?q=${encodeURIComponent(queryStr.trim())}`);
    const data = await parseApiJson(res);
    const items = Array.isArray(data.products) ? data.products : [];
    items.forEach(writeBarcodeCacheEntry);
    return items;
  } catch (err) {
    if (isNetworkFailure(err)) {
      return getCachedBarcodeProducts()
        .filter((p) => `${p.foodName} ${p.brand || ''} ${p.barcode}`.toLowerCase().includes(q))
        .slice(0, 12);
    }
    throw err;
  }
}

export async function fetchAiRecipeRecommendations(params: {
  recipes: HealthyRecipe[];
  targets: DailyNutritionTargets;
  caloriesLogged: number;
  proteinLoggedG: number;
  dietaryFilter: 'all' | 'veg' | 'non_veg';
  availableIngredients?: string;
  recentScans?: string[];
}): Promise<AiRecipeRecommendation[]> {
  const filteredPool = params.recipes.filter((r) => {
    if (params.dietaryFilter === 'veg') return r.isVegetarian;
    if (params.dietaryFilter === 'non_veg') return !r.isVegetarian;
    return true;
  });

  const compactCatalog = filteredPool.slice(0, 110).map((r) => ({
    id: r.id,
    name: r.name,
    meal: r.mealType,
    veg: r.isVegetarian,
    kcal: r.perServing.calories,
    p: r.perServing.proteinG,
    ing: r.ingredients.slice(0, 4).map((i) => i.name).join(', '),
  }));

  const res = await fetch('/api/food/recommend-recipes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      catalogSummaries: compactCatalog,
      userGoal: params.targets.primaryGoalLabel,
      calorieTarget: params.targets.calorieTarget,
      proteinTargetG: params.targets.proteinTargetG,
      caloriesLogged: params.caloriesLogged,
      proteinLoggedG: params.proteinLoggedG,
      dietaryFilter: params.dietaryFilter,
      availableIngredients: params.availableIngredients || '',
      recentScans: params.recentScans || [],
    }),
  });
  const data = await parseApiJson(res);
  return Array.isArray(data.recommendations) ? data.recommendations : [];
}

// ================= FIRESTORE + OFFLINE QUEUE PERSISTENCE =================

function shrinkThumbnailDataUrl(dataUrl?: string | null): string | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (dataUrl.length <= 280_000) return dataUrl;
  return null;
}

export function getPendingOfflineFoodScans(): FoodScanAnalysis[] {
  try {
    const raw = localStorage.getItem(OFFLINE_SCANS_QUEUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveOfflineScanQueue(items: FoodScanAnalysis[]) {
  try {
    localStorage.setItem(OFFLINE_SCANS_QUEUE_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

export function getPendingOfflineFoodLogs(): FoodLogEntry[] {
  try {
    const raw = localStorage.getItem(OFFLINE_LOGS_QUEUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveOfflineLogQueue(items: FoodLogEntry[]) {
  try {
    localStorage.setItem(OFFLINE_LOGS_QUEUE_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // ignore
  }
}

function notifyOfflineNutritionUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amazetrack_offline_nutrition_updated'));
  }
}

async function writeFoodScanDoc(uid: string, scan: FoodScanAnalysis): Promise<void> {
  const docId = scan.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  const path = `users/${uid}/foodScans/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'foodScans', docId), {
      id: docId,
      userId: uid,
      foodName: scan.foodName.slice(0, 140),
      category: (scan.category || 'Food').slice(0, 80),
      cuisine: (scan.cuisine || '').slice(0, 60),
      scanMethod: scan.scanMethod,
      sourceType: scan.sourceType,
      sourceLabel: scan.sourceLabel.slice(0, 120),
      confidence: scan.confidence,
      portionSizeLabel: scan.portionSizeLabel.slice(0, 120),
      estimatedWeightGrams: scan.estimatedWeightGrams ?? null,
      portionConfirmationNeeded: Boolean(scan.portionConfirmationNeeded),
      ingredients: scan.ingredients.slice(0, 30),
      per100g: scan.per100g,
      perServing: scan.perServing,
      imageDataUrl: shrinkThumbnailDataUrl(scan.imageDataUrl),
      barcode: scan.barcode || null,
      brand: scan.brand ? scan.brand.slice(0, 100) : null,
      ingredientsText: scan.ingredientsText ? scan.ingredientsText.slice(0, 1500) : null,
      allergens: (scan.allergens || []).slice(0, 20),
      nutriScore: scan.nutriScore || null,
      novaGroup: scan.novaGroup ?? null,
      aiInsights: scan.aiInsights || null,
      createdAt: scan.createdAt || Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function saveFoodScanRecord(scan: FoodScanAnalysis): Promise<void> {
  const uid = auth.currentUser?.uid;
  const docId = scan.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);

  if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const queue = getPendingOfflineFoodScans().filter((s) => s.id !== docId);
    queue.unshift({
      ...scan,
      id: docId,
      imageDataUrl: shrinkThumbnailDataUrl(scan.imageDataUrl),
      offlineQueued: true,
    });
    saveOfflineScanQueue(queue);
    notifyOfflineNutritionUpdated();
    return;
  }

  try {
    await writeFoodScanDoc(uid, scan);
  } catch {
    const queue = getPendingOfflineFoodScans().filter((s) => s.id !== docId);
    queue.unshift({
      ...scan,
      id: docId,
      imageDataUrl: shrinkThumbnailDataUrl(scan.imageDataUrl),
      offlineQueued: true,
    });
    saveOfflineScanQueue(queue);
    notifyOfflineNutritionUpdated();
  }
}

export async function deleteFoodScanRecord(scanId: string): Promise<void> {
  const pending = getPendingOfflineFoodScans();
  if (pending.some((s) => s.id === scanId)) {
    saveOfflineScanQueue(pending.filter((s) => s.id !== scanId));
    notifyOfflineNutritionUpdated();
  }

  const uid = auth.currentUser?.uid;
  if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'foodScans', scanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/foodScans/${scanId}`);
    throw err;
  }
}

export function subscribeToFoodScans(
  uid: string,
  onUpdate: (scans: FoodScanAnalysis[]) => void
): () => void {
  const q = query(
    collection(db, 'users', uid, 'foodScans'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as FoodScanAnalysis), id: d.id }));
      onUpdate(items);
    },
    (err) => {
      console.warn('Could not subscribe to foodScans:', err);
    }
  );
}

export async function addEntryToFoodLog(
  entry: Omit<FoodLogEntry, 'id' | 'userId'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  const docId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const queue = getPendingOfflineFoodLogs();
    queue.unshift({
      ...entry,
      id: docId,
      userId: uid || 'offline',
      foodName: entry.foodName.slice(0, 140),
      sourceLabel: entry.sourceLabel.slice(0, 120),
      offlineQueued: true,
      createdAt: entry.createdAt || Date.now(),
    });
    saveOfflineLogQueue(queue);
    notifyOfflineNutritionUpdated();
    return;
  }

  const path = `users/${uid}/foodLog/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'foodLog', docId), {
      ...entry,
      id: docId,
      userId: uid,
      foodName: entry.foodName.slice(0, 140),
      sourceLabel: entry.sourceLabel.slice(0, 120),
      createdAt: entry.createdAt || Date.now(),
    });
  } catch (err) {
    if (isNetworkFailure(err)) {
      const queue = getPendingOfflineFoodLogs();
      queue.unshift({
        ...entry,
        id: docId,
        userId: uid,
        foodName: entry.foodName.slice(0, 140),
        sourceLabel: entry.sourceLabel.slice(0, 120),
        offlineQueued: true,
        createdAt: entry.createdAt || Date.now(),
      });
      saveOfflineLogQueue(queue);
      notifyOfflineNutritionUpdated();
      return;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function deleteFoodLogEntry(entryId: string): Promise<void> {
  const pending = getPendingOfflineFoodLogs();
  if (pending.some((l) => l.id === entryId)) {
    saveOfflineLogQueue(pending.filter((l) => l.id !== entryId));
    notifyOfflineNutritionUpdated();
  }

  const uid = auth.currentUser?.uid;
  if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'foodLog', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/foodLog/${entryId}`);
    throw err;
  }
}

export async function flushOfflineNutritionQueue(uid?: string): Promise<number> {
  if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;

  let syncedCount = 0;
  const pendingScans = getPendingOfflineFoodScans();
  if (pendingScans.length > 0) {
    const remaining: FoodScanAnalysis[] = [];
    for (const scan of pendingScans) {
      try {
        await writeFoodScanDoc(uid, scan);
        syncedCount += 1;
      } catch {
        remaining.push(scan);
      }
    }
    saveOfflineScanQueue(remaining);
  }

  const pendingLogs = getPendingOfflineFoodLogs();
  if (pendingLogs.length > 0) {
    const remainingLogs: FoodLogEntry[] = [];
    for (const entry of pendingLogs) {
      try {
        const docId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
        const { offlineQueued: _discard, ...clean } = entry;
        await setDoc(doc(db, 'users', uid, 'foodLog', docId), {
          ...clean,
          id: docId,
          userId: uid,
          foodName: entry.foodName.slice(0, 140),
          sourceLabel: entry.sourceLabel.slice(0, 120),
          createdAt: entry.createdAt || Date.now(),
        });
        syncedCount += 1;
      } catch {
        remainingLogs.push(entry);
      }
    }
    saveOfflineLogQueue(remainingLogs);
  }

  if (syncedCount > 0) {
    notifyOfflineNutritionUpdated();
  }
  return syncedCount;
}

export function subscribeToDailyFoodLog(
  uid: string,
  onUpdate: (entries: FoodLogEntry[]) => void
): () => void {
  const q = query(
    collection(db, 'users', uid, 'foodLog'),
    orderBy('createdAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as FoodLogEntry), id: d.id }));
      onUpdate(items);
    },
    (err) => {
      console.warn('Could not subscribe to foodLog:', err);
    }
  );
}

export async function toggleFavoriteRecipe(
  recipe: HealthyRecipe,
  currentlyFavorite: boolean
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const ref = doc(db, 'users', uid, 'favoriteRecipes', recipe.id);
  try {
    if (currentlyFavorite) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        recipeId: recipe.id,
        recipeName: recipe.name.slice(0, 120),
        savedAt: Date.now(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/favoriteRecipes/${recipe.id}`);
    throw err;
  }
}

export function subscribeToFavoriteRecipeIds(
  uid: string,
  onUpdate: (ids: Set<string>) => void
): () => void {
  return onSnapshot(
    collection(db, 'users', uid, 'favoriteRecipes'),
    (snap) => {
      onUpdate(new Set(snap.docs.map((d) => d.id)));
    },
    () => {}
  );
}
