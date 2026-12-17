import express from 'express';
import { createHash } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  calculateNutrientsFromIngredients,
  matchFoodReference,
  scaleNutrientProfile,
} from '../data/nutritionReferenceDb.ts';
import type {
  FoodAiInsights,
  FoodScanAnalysis,
  LabelOcrExtraction,
  NutrientProfile,
} from '../types/nutrition.ts';

const FAST_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODEL = 'gemini-4-hydrogen';
const OFF_FIELDS =
  'code,product_name,product_name_en,brands,image_url,image_front_url,ingredients_text,ingredients_text_en,allergens_tags,nutriments,nutriscore_grade,nutrition_grades,nova_group,serving_size,serving_quantity,quantity,categories_tags';

const MAX_CACHE_ENTRIES = 60;
const foodVisionCache = new Map<string, any>();
const foodInsightsCache = new Map<string, FoodAiInsights>();
const recipeRecCache = new Map<string, any[]>();

function cacheGet<T>(map: Map<string, T>, key: string): T | null {
  const val = map.get(key);
  if (val === undefined) return null;
  map.delete(key);
  map.set(key, val);
  return val;
}

function cacheSet<T>(map: Map<string, T>, key: string, value: T) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
    else break;
  }
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function createFastInteraction(
  ai: GoogleGenAI,
  params: {
    system_instruction: string;
    input: any;
    schema: any;
  }
) {
  const runModel = (model: string, thinking_level: 'minimal' | 'low', timeoutMs: number) =>
    withTimeout(
      ai.interactions.create({
        model,
        system_instruction: params.system_instruction,
        input: params.input,
        generation_config: { thinking_level },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        store: false,
      }),
      timeoutMs,
      model
    );

  try {
    return await runModel(FAST_GEMINI_MODEL, 'minimal', 11000);
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (
      msg.includes('503') ||
      msg.includes('404') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('timed out')
    ) {
      return await runModel(FALLBACK_GEMINI_MODEL, 'low', 12000);
    }
    throw err;
  }
}

const MEDICAL_DISCLAIMER =
  'Nutritional insights are educational estimates for fitness planning and not medical or clinical dietary advice.';

function extractJsonObject(text: string): any {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; base64Data: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data || base64Data.length > 7_500_000) return null;
  return { mimeType, base64Data };
}

function safeNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
}

function normalizeNutrientProfile(raw: any): NutrientProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const calories = safeNum(raw.calories);
  const energyKj =
    safeNum(raw.energyKj) ?? (calories !== null ? Math.round(calories * 4.184) : null);

  const profile: NutrientProfile = {
    calories: calories !== null ? Math.round(calories) : null,
    energyKj: energyKj !== null ? Math.round(energyKj) : null,
    proteinG: safeNum(raw.proteinG),
    carbsG: safeNum(raw.carbsG),
    fatG: safeNum(raw.fatG),
    fibreG: safeNum(raw.fibreG),
    sugarG: safeNum(raw.sugarG),
    addedSugarG: safeNum(raw.addedSugarG),
    saturatedFatG: safeNum(raw.saturatedFatG),
    transFatG: safeNum(raw.transFatG),
    sodiumMg: raw.sodiumMg !== null && raw.sodiumMg !== undefined ? safeNum(raw.sodiumMg) : null,
    potassiumMg:
      raw.potassiumMg !== null && raw.potassiumMg !== undefined ? safeNum(raw.potassiumMg) : null,
    calciumMg:
      raw.calciumMg !== null && raw.calciumMg !== undefined ? safeNum(raw.calciumMg) : null,
    ironMg: safeNum(raw.ironMg),
  };

  const hasAny = Object.values(profile).some((v) => v !== null);
  return hasAny ? profile : null;
}

function parseServingGramsFromString(servingSize?: string | null, servingQty?: unknown): number | null {
  const qNum = Number(servingQty);
  if (Number.isFinite(qNum) && qNum > 0 && qNum < 5000) {
    return Math.round(qNum);
  }
  if (!servingSize || typeof servingSize !== 'string') return null;
  const gMatch = /(\d+(?:\.\d+)?)\s*(?:g|gm|grams|ml)\b/i.exec(servingSize);
  if (gMatch) {
    const val = Number(gMatch[1]);
    if (Number.isFinite(val) && val > 0 && val < 5000) return Math.round(val);
  }
  return null;
}

function buildOpenFoodFactsNutrients(nutriments: any, suffix: '_100g' | '_serving'): NutrientProfile | null {
  if (!nutriments || typeof nutriments !== 'object') return null;
  const pick = (base: string): number | null => {
    const v = nutriments[`${base}${suffix}`];
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const kcal = pick('energy-kcal');
  const kj = pick('energy-kj') ?? pick('energy');
  const resolvedKcal =
    kcal !== null ? Math.round(kcal) : kj !== null ? Math.round(kj / 4.184) : null;
  const resolvedKj =
    kj !== null ? Math.round(kj) : resolvedKcal !== null ? Math.round(resolvedKcal * 4.184) : null;

  const sodiumG = pick('sodium');
  const saltG = pick('salt');
  const sodiumMg =
    sodiumG !== null
      ? Math.round(sodiumG * 1000)
      : saltG !== null
      ? Math.round(saltG * 393.4)
      : null;

  const potassiumG = pick('potassium');
  const calciumG = pick('calcium');
  const ironG = pick('iron');

  const profile: NutrientProfile = {
    calories: resolvedKcal,
    energyKj: resolvedKj,
    proteinG: safeNum(pick('proteins')),
    carbsG: safeNum(pick('carbohydrates')),
    fatG: safeNum(pick('fat')),
    fibreG: safeNum(pick('fiber')),
    sugarG: safeNum(pick('sugars')),
    addedSugarG: safeNum(pick('added-sugars')),
    saturatedFatG: safeNum(pick('saturated-fat')),
    transFatG: safeNum(pick('trans-fat')),
    sodiumMg,
    potassiumMg: potassiumG !== null ? Math.round(potassiumG * 1000) : null,
    calciumMg: calciumG !== null ? Math.round(calciumG * 1000) : null,
    ironMg: ironG !== null ? safeNum(ironG * 1000) : null,
  };

  const hasAny = Object.values(profile).some((v) => v !== null);
  return hasAny ? profile : null;
}

const INSIGHTS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    eatRecommendation: {
      type: 'string',
      enum: ['Eat It', 'Eat in Moderation', "Don't Eat"],
    },
    calorieSummary: { type: 'string' },
    recommendationReason: { type: 'string' },
    betterAlternative: { type: 'string' },
    overallQuality: { type: 'string' },
    qualityRating: { type: 'string', enum: ['Optimal', 'Balanced', 'Moderate', 'Indulgent'] },
    workoutTimingFit: { type: 'string' },
    benefits: { type: 'array', items: { type: 'string' } },
    disadvantages: { type: 'array', items: { type: 'string' } },
    improvementSuggestions: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'eatRecommendation',
    'calorieSummary',
    'recommendationReason',
    'betterAlternative',
    'overallQuality',
    'qualityRating',
    'workoutTimingFit',
    'benefits',
    'disadvantages',
    'improvementSuggestions',
  ],
};

async function generateAiFoodInsightsInternal(
  ai: GoogleGenAI,
  payload: {
    foodName: string;
    category?: string;
    portionSizeLabel?: string;
    estimatedWeightGrams?: number | null;
    perServing: NutrientProfile | null;
    per100g: NutrientProfile | null;
    ingredientsText?: string | null;
    userGoal?: string;
    dailyCalorieTarget?: number;
    dailyProteinTargetG?: number;
  }
): Promise<FoodAiInsights> {
  const servingKcal = payload.perServing?.calories ?? payload.per100g?.calories ?? null;
  const prompt = `Give a clear, honest recommendation on whether the athlete should eat this food or skip it, using ONLY the provided nutrition numbers.

FOOD: ${payload.foodName} (${payload.category || 'Meal'})
SERVING: ${payload.portionSizeLabel || '1 serving'}${payload.estimatedWeightGrams ? ` (${payload.estimatedWeightGrams}g)` : ''}
PER SERVING: ${JSON.stringify(payload.perServing || {})}
PER 100G: ${JSON.stringify(payload.per100g || {})}
${payload.ingredientsText ? `INGREDIENTS: ${payload.ingredientsText.slice(0, 400)}` : ''}
GOAL: ${payload.userGoal || 'General Fitness'} (${payload.dailyCalorieTarget || 2200} kcal/day, ${payload.dailyProteinTargetG || 110}g protein/day)

RULES:
- Judge by actual nutritional benefit to the body, NOT calories alone:
  * Nutrient-dense high-calorie meals (good protein/fibre/healthy fats, e.g. salmon quinoa, egg-paneer wrap, balanced thali) -> "Eat It" (or "Eat in Moderation" if very large portion).
  * Empty-calorie, ultra-processed, deep-fried, sugary, low-protein/low-fibre foods that do not improve body health -> "Don't Eat" and advise trying something healthier.
- calorieSummary: State clearly how many calories this contains (e.g., "${servingKcal ?? '--'} kcal per serving · Xg protein, Yg sugar, Zg fibre").
- recommendationReason: 1-2 crisp sentences stating directly whether to take it or avoid it and how it helps or hurts the body.
- betterAlternative: Concrete healthier swap to try instead if "Don't Eat" or "Eat in Moderation" (short empty string "" if "Eat It").
- overallQuality: 1 concise sentence.
- qualityRating: "Optimal" | "Balanced" | "Moderate" | "Indulgent".
- workoutTimingFit: 1 short sentence (pre-workout, post-workout, anytime meal, or skip around training).
- benefits: max 2 short points.
- disadvantages: max 2 short points.
- improvementSuggestions: max 2 short practical tweaks.`;

  const insightKey = sha256(
    JSON.stringify({
      f: payload.foodName.toLowerCase(),
      c: servingKcal,
      p: payload.perServing?.proteinG ?? null,
      s: payload.perServing?.sugarG ?? null,
      g: payload.userGoal || '',
      ct: payload.dailyCalorieTarget || 2200,
    })
  );
  const cachedInsight = cacheGet(foodInsightsCache, insightKey);
  if (cachedInsight) return cachedInsight;

  const interaction = await createFastInteraction(ai, {
    system_instruction:
      'You are a decisive sports nutritionist. Keep responses ultra-concise (under 150 words total). Always state exact calories from the supplied data and clearly tell the user whether to eat it or skip it for body health.',
    input: prompt,
    schema: INSIGHTS_JSON_SCHEMA as any,
  });

  const parsed = extractJsonObject(interaction.output_text || '{}');
  const validRatings = new Set(['Optimal', 'Balanced', 'Moderate', 'Indulgent']);
  const validRecs = new Set(['Eat It', 'Eat in Moderation', "Don't Eat"]);

  const result: FoodAiInsights = {
    eatRecommendation: validRecs.has(parsed.eatRecommendation)
      ? parsed.eatRecommendation
      : 'Eat in Moderation',
    calorieSummary: String(
      parsed.calorieSummary ||
        (servingKcal !== null
          ? `Contains ${servingKcal} kcal per serving.`
          : 'Calorie details unmeasured.')
    ),
    recommendationReason: String(
      parsed.recommendationReason || parsed.overallQuality || 'Evaluate portion size against your daily goals.'
    ),
    betterAlternative: String(parsed.betterAlternative || ''),
    overallQuality: String(parsed.overallQuality || 'Evaluated nutritional profile.'),
    qualityRating: validRatings.has(parsed.qualityRating) ? parsed.qualityRating : 'Balanced',
    workoutTimingFit: String(parsed.workoutTimingFit || ''),
    benefits: Array.isArray(parsed.benefits) ? parsed.benefits.map(String).slice(0, 3) : [],
    disadvantages: Array.isArray(parsed.disadvantages)
      ? parsed.disadvantages.map(String).slice(0, 3)
      : [],
    improvementSuggestions: Array.isArray(parsed.improvementSuggestions)
      ? parsed.improvementSuggestions.map(String).slice(0, 3)
      : [],
    disclaimer: MEDICAL_DISCLAIMER,
  };
  cacheSet(foodInsightsCache, insightKey, result);
  return result;
}

function handleAiError(res: express.Response, err: any, fallbackMessage: string) {
  const msg = String(err?.message || err || fallbackMessage);
  console.error('Food AI API error:', msg);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
    return res.status(429).json({
      error: 'AI quota limit reached right now. Please try again in a moment or use manual entry.',
      code: 'QUOTA_EXCEEDED',
    });
  }
  return res.status(502).json({
    error: msg || fallbackMessage,
    code: 'AI_UPSTREAM_ERROR',
  });
}

export function registerFoodNutritionRoutes(
  app: express.Express,
  ai: GoogleGenAI | null,
  createRateLimiter: (limit: number, windowMs: number) => express.RequestHandler
) {
  const largeJsonParser = express.json({ limit: '6mb' });

  // 1. FOOD IMAGE RECOGNITION + REFERENCE DB PIPELINE + GEMINI INSIGHTS
  app.post(
    '/api/food/analyze-image',
    largeJsonParser,
    createRateLimiter(20, 60 * 1000),
    async (req, res) => {
      if (!ai) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
          code: 'API_KEY_MISSING',
          requiresApiKey: true,
        });
      }

      const image = parseDataUrlImage(req.body?.imageDataUrl);
      if (!image) {
        return res.status(400).json({
          error: 'Please provide a valid JPEG, PNG, or WebP food photo under 5 MB.',
        });
      }

      const mealHint =
        typeof req.body?.mealHint === 'string' ? req.body.mealHint.trim().slice(0, 140) : '';
      const overrideWeightGrams =
        typeof req.body?.overrideWeightGrams === 'number' &&
        Number.isFinite(req.body.overrideWeightGrams) &&
        req.body.overrideWeightGrams > 0 &&
        req.body.overrideWeightGrams <= 5000
          ? Math.round(req.body.overrideWeightGrams)
          : null;
      const userGoal = typeof req.body?.userGoal === 'string' ? req.body.userGoal.slice(0, 60) : '';
      const dailyCalorieTarget = Number(req.body?.dailyCalorieTarget) || 2200;
      const dailyProteinTargetG = Number(req.body?.dailyProteinTargetG) || 110;

      try {
        const visionSchema = {
          type: 'object',
          properties: {
            isFoodImage: { type: 'boolean' },
            foodName: { type: 'string' },
            category: { type: 'string' },
            cuisine: { type: 'string' },
            portionSizeLabel: { type: 'string' },
            estimatedWeightGrams: { type: 'number' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            portionConfirmationNeeded: { type: 'boolean' },
            ingredients: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  estimatedGrams: { type: 'number' },
                },
                required: ['name', 'estimatedGrams'],
              },
            },
            fallbackPer100g: {
              type: 'object',
              properties: {
                calories: { type: 'number' },
                proteinG: { type: 'number' },
                carbsG: { type: 'number' },
                fatG: { type: 'number' },
                fibreG: { type: 'number' },
              },
              required: ['calories', 'proteinG', 'carbsG', 'fatG'],
            },
          },
          required: [
            'isFoodImage',
            'foodName',
            'category',
            'cuisine',
            'portionSizeLabel',
            'estimatedWeightGrams',
            'confidence',
            'portionConfirmationNeeded',
            'ingredients',
          ],
        };

        const visionPrompt = `Identify food in image.${
          mealHint ? ` Hint: "${mealHint}".` : ''
        }${
          overrideWeightGrams
            ? ` Weight: ${overrideWeightGrams}g.`
            : ''
        }
isFoodImage: true if food/drink visible.
foodName: exact dish (Idli, Masala Dosa, Pongal, Sambar, Biryani, Chapati, Paneer Tikka, Dal, Salad, Smoothie, etc).
ingredients: max 5 key items with estimatedGrams.
fallbackPer100g: whole dish macros/100g.`;

        const visionKey = sha256(
          `${image.base64Data.slice(0, 4096)}|${image.base64Data.length}|${mealHint}|${overrideWeightGrams ?? ''}`
        );
        let recognized = cacheGet<any>(foodVisionCache, visionKey);
        if (!recognized) {
          const visionInteraction = await createFastInteraction(ai, {
            system_instruction:
              'Fast food vision parser. Return concise JSON only: exact dish name, category, cuisine, portionSizeLabel, estimatedWeightGrams, confidence, portionConfirmationNeeded, up to 5 main ingredients, and fallbackPer100g.',
            input: [
              { type: 'text', text: visionPrompt },
              { type: 'image', data: image.base64Data, mime_type: image.mimeType },
            ],
            schema: visionSchema as any,
          });
          recognized = extractJsonObject(visionInteraction.output_text || '{}');
          if (recognized && recognized.isFoodImage !== false) {
            cacheSet(foodVisionCache, visionKey, recognized);
          }
        }

        if (recognized.isFoodImage === false) {
          return res.status(422).json({
            error:
              'No recognizable food or beverage was detected in this photo. Please retake a clear photo centered on the meal.',
            code: 'NOT_FOOD_IMAGE',
          });
        }

        const rawIngredients = Array.isArray(recognized.ingredients) ? recognized.ingredients : [];
        const targetWeight =
          overrideWeightGrams ||
          Math.max(20, Math.round(Number(recognized.estimatedWeightGrams) || 200));

        const dishFallback = recognized.fallbackPer100g
          ? {
              calories: safeNum(recognized.fallbackPer100g.calories),
              proteinG: safeNum(recognized.fallbackPer100g.proteinG),
              carbsG: safeNum(recognized.fallbackPer100g.carbsG),
              fatG: safeNum(recognized.fallbackPer100g.fatG),
              fibreG: safeNum(recognized.fallbackPer100g.fibreG),
            }
          : undefined;

        // Ground ingredients & dish against verified IFCT/USDA DB
        const dishMatch = matchFoodReference(String(recognized.foodName || ''));
        let dbResult = calculateNutrientsFromIngredients(
          rawIngredients.map((ing: any) => ({
            name: String(ing.name || 'Ingredient'),
            grams: Math.max(1, Number(ing.estimatedGrams) || 30),
            fallbackPer100g: dishFallback,
          }))
        );

        let perServing = dbResult.perServing;
        let per100g = dbResult.per100g;
        let finalWeight = dbResult.totalWeightGrams || targetWeight;
        let sourceLabel = 'USDA / IFCT Nutrition DB + AI Vision Portion';

        // If the recognized meal matches a whole composite dish in our IFCT/USDA database
        // and the ingredient breakdown was sparse or mostly unmatched, anchor to dish reference DB!
        if (dishMatch && (rawIngredients.length <= 2 || dbResult.dbMatchedWeightRatio < 0.55)) {
          finalWeight = targetWeight;
          per100g = dishMatch.per100g;
          perServing = scaleNutrientProfile(dishMatch.per100g, finalWeight / 100) || dbResult.perServing;
          sourceLabel = `${dishMatch.source} (${dishMatch.name}) + AI Portion`;
        } else if (overrideWeightGrams && finalWeight > 0 && finalWeight !== overrideWeightGrams) {
          const factor = overrideWeightGrams / finalWeight;
          perServing = scaleNutrientProfile(perServing, factor) || perServing;
          finalWeight = overrideWeightGrams;
        }

        const includeInsights = req.body?.includeInsights === true;
        const aiInsights = includeInsights
          ? await generateAiFoodInsightsInternal(ai, {
              foodName: String(recognized.foodName || 'Recognized Meal'),
              category: String(recognized.category || 'Meal'),
              portionSizeLabel: String(
                recognized.portionSizeLabel || `${finalWeight}g serving`
              ),
              estimatedWeightGrams: finalWeight,
              perServing,
              per100g,
              ingredientsText: dbResult.recognizedIngredients.map((i) => i.name).join(', '),
              userGoal,
              dailyCalorieTarget,
              dailyProteinTargetG,
            })
          : null;

        const payload: FoodScanAnalysis = {
          id: `scan_${Date.now()}`,
          foodName: String(recognized.foodName || 'Recognized Meal'),
          category: String(recognized.category || 'Prepared Dish'),
          cuisine: String(recognized.cuisine || ''),
          scanMethod: 'camera',
          sourceType: 'nutrition_db_ai',
          sourceLabel,
          confidence:
            recognized.confidence === 'high' ||
            recognized.confidence === 'medium' ||
            recognized.confidence === 'low'
              ? recognized.confidence
              : 'medium',
          portionSizeLabel: String(
            recognized.portionSizeLabel || `${finalWeight}g estimated serving`
          ),
          estimatedWeightGrams: finalWeight,
          portionConfirmationNeeded: Boolean(recognized.portionConfirmationNeeded),
          portionNotes: recognized.portionNotes ? String(recognized.portionNotes) : undefined,
          ingredients: dbResult.recognizedIngredients,
          per100g,
          perServing,
          aiInsights,
          createdAt: Date.now(),
        };

        return res.json({ success: true, analysis: payload });
      } catch (err: any) {
        return handleAiError(res, err, 'Could not analyse food photo.');
      }
    }
  );

  // 2. NUTRITION LABEL OCR (NutriLabel-style structured table extraction)
  app.post(
    '/api/food/ocr-label',
    largeJsonParser,
    createRateLimiter(20, 60 * 1000),
    async (req, res) => {
      if (!ai) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
          code: 'API_KEY_MISSING',
          requiresApiKey: true,
        });
      }

      const image = parseDataUrlImage(req.body?.imageDataUrl);
      if (!image) {
        return res.status(400).json({
          error: 'Please provide a clear nutrition label image under 5 MB.',
        });
      }

      const userGoal = typeof req.body?.userGoal === 'string' ? req.body.userGoal.slice(0, 60) : '';
      const dailyCalorieTarget = Number(req.body?.dailyCalorieTarget) || 2200;
      const dailyProteinTargetG = Number(req.body?.dailyProteinTargetG) || 110;

      try {
        const nutrientObjSchema = {
          type: ['object', 'null'],
          properties: {
            calories: { type: ['number', 'null'] },
            energyKj: { type: ['number', 'null'] },
            proteinG: { type: ['number', 'null'] },
            carbsG: { type: ['number', 'null'] },
            fatG: { type: ['number', 'null'] },
            fibreG: { type: ['number', 'null'] },
            sugarG: { type: ['number', 'null'] },
            addedSugarG: { type: ['number', 'null'] },
            saturatedFatG: { type: ['number', 'null'] },
            transFatG: { type: ['number', 'null'] },
            sodiumMg: { type: ['number', 'null'] },
            potassiumMg: { type: ['number', 'null'] },
            calciumMg: { type: ['number', 'null'] },
            ironMg: { type: ['number', 'null'] },
          },
        };

        const ocrSchema = {
          type: 'object',
          properties: {
            hasReadableLabel: { type: 'boolean' },
            productName: { type: 'string' },
            servingSizeText: { type: ['string', 'null'] },
            servingSizeGrams: { type: ['number', 'null'] },
            reportedBasis: {
              type: 'string',
              enum: ['per_100g', 'per_serving', 'both', 'unknown'],
            },
            per100g: nutrientObjSchema,
            perServing: nutrientObjSchema,
            ingredientsText: { type: ['string', 'null'] },
            allergens: { type: 'array', items: { type: 'string' } },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            notes: { type: 'string' },
          },
          required: ['hasReadableLabel', 'productName', 'reportedBasis', 'confidence'],
        };

        const ocrPrompt = `Read the printed Nutrition Facts / Nutrition Information table from this food packaging image.

STRICT EXTRACTION RULES:
- Extract ONLY values explicitly printed on the label. Do NOT guess or invent missing nutrients—return null for any nutrient not printed.
- Pay close attention to units: convert grams of sodium/salt if needed (1g salt = 393.4mg sodium; 1g sodium = 1000mg sodium), otherwise report sodium/potassium/calcium/iron in mg.
- Distinguish clearly between the "Per 100g / 100ml" column (per100g) and the "Per Serving" column (perServing).
- Extract servingSizeGrams ONLY if an explicit gram or ml weight is stated on the label (otherwise null).
- Extract ingredientsText and allergens if visible.`;

        const ocrInteraction = await createFastInteraction(ai, {
          system_instruction:
            'You are a high-precision Nutrition Label OCR parser. Never hallucinate numbers not visible on the packaging; return null for unread cells.',
          input: [
            { type: 'text', text: ocrPrompt },
            { type: 'image', data: image.base64Data, mime_type: image.mimeType },
          ],
          schema: ocrSchema as any,
        });

        const parsed = extractJsonObject(ocrInteraction.output_text || '{}');
        if (parsed.hasReadableLabel === false) {
          return res.status(422).json({
            error:
              'Could not read a Nutrition Facts table in this photo. Please hold steady, avoid glare, and crop around the nutrition table.',
            code: 'LABEL_UNREADABLE',
          });
        }

        let per100g = normalizeNutrientProfile(parsed.per100g);
        let perServing = normalizeNutrientProfile(parsed.perServing);
        const servingGrams =
          typeof parsed.servingSizeGrams === 'number' &&
          Number.isFinite(parsed.servingSizeGrams) &&
          parsed.servingSizeGrams > 0
            ? Math.round(parsed.servingSizeGrams)
            : null;

        // Only compute cross-basis conversion when an explicit servingSizeGrams is verified
        if (!perServing && per100g && servingGrams) {
          perServing = scaleNutrientProfile(per100g, servingGrams / 100);
        } else if (!per100g && perServing && servingGrams) {
          per100g = scaleNutrientProfile(perServing, 100 / servingGrams);
        }

        const extraction: LabelOcrExtraction = {
          productName: String(parsed.productName || 'Packaged Food Product').trim(),
          servingSizeText: parsed.servingSizeText ? String(parsed.servingSizeText) : null,
          servingSizeGrams: servingGrams,
          reportedBasis: parsed.reportedBasis || 'unknown',
          per100g,
          perServing,
          ingredientsText: parsed.ingredientsText ? String(parsed.ingredientsText) : null,
          allergens: Array.isArray(parsed.allergens) ? parsed.allergens.map(String) : [],
          confidence:
            parsed.confidence === 'high' ||
            parsed.confidence === 'medium' ||
            parsed.confidence === 'low'
              ? parsed.confidence
              : 'medium',
          notes: parsed.notes ? String(parsed.notes) : undefined,
        };

        const includeInsights = req.body?.includeInsights === true;
        let aiInsights: FoodAiInsights | null = null;
        if (includeInsights && (perServing || per100g)) {
          aiInsights = await generateAiFoodInsightsInternal(ai, {
            foodName: extraction.productName,
            category: 'Packaged Food (Nutrition Label)',
            portionSizeLabel:
              extraction.servingSizeText ||
              (servingGrams ? `${servingGrams}g serving` : 'Per 100g'),
            estimatedWeightGrams: servingGrams,
            perServing: perServing || per100g,
            per100g,
            ingredientsText: extraction.ingredientsText,
            userGoal,
            dailyCalorieTarget,
            dailyProteinTargetG,
          });
        }

        return res.json({ success: true, extraction, aiInsights });
      } catch (err: any) {
        return handleAiError(res, err, 'Could not read nutrition label.');
      }
    }
  );

  // 3. GENERATE / REFRESH PERSONALIZED AI FOOD INSIGHTS FROM VERIFIED NUTRIENTS
  app.post(
    '/api/food/insights',
    largeJsonParser,
    createRateLimiter(30, 60 * 1000),
    async (req, res) => {
      if (!ai) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
          code: 'API_KEY_MISSING',
          requiresApiKey: true,
        });
      }

      const body = req.body || {};
      const foodName = typeof body.foodName === 'string' ? body.foodName.trim().slice(0, 140) : '';
      if (!foodName) {
        return res.status(400).json({ error: 'foodName is required.' });
      }

      try {
        const insights = await generateAiFoodInsightsInternal(ai, {
          foodName,
          category: typeof body.category === 'string' ? body.category.slice(0, 80) : undefined,
          portionSizeLabel:
            typeof body.portionSizeLabel === 'string'
              ? body.portionSizeLabel.slice(0, 80)
              : undefined,
          estimatedWeightGrams: safeNum(body.estimatedWeightGrams),
          perServing: normalizeNutrientProfile(body.perServing),
          per100g: normalizeNutrientProfile(body.per100g),
          ingredientsText:
            typeof body.ingredientsText === 'string' ? body.ingredientsText.slice(0, 800) : null,
          userGoal: typeof body.userGoal === 'string' ? body.userGoal.slice(0, 60) : undefined,
          dailyCalorieTarget: Number(body.dailyCalorieTarget) || 2200,
          dailyProteinTargetG: Number(body.dailyProteinTargetG) || 110,
        });

        return res.json({ success: true, aiInsights: insights });
      } catch (err: any) {
        return handleAiError(res, err, 'Could not generate AI food insights.');
      }
    }
  );

  // 4. OPEN FOOD FACTS BARCODE LOOKUP
  app.get('/api/food/barcode/:code', createRateLimiter(45, 60 * 1000), async (req, res) => {
    const rawCode = String(req.params.code || '').replace(/[^0-9]/g, '');
    if (rawCode.length < 6 || rawCode.length > 18) {
      return res.status(400).json({ error: 'Invalid barcode format. Expected 8-14 digits.' });
    }

    try {
      const url = `https://world.openfoodfacts.org/api/v2/product/${rawCode}?fields=${encodeURIComponent(
        OFF_FIELDS
      )}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'AmazeTrackNutrition/1.0 (https://amazetrack.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return res.status(404).json({
          error: `Product barcode ${rawCode} was not found in Open Food Facts.`,
          code: 'BARCODE_NOT_FOUND',
          barcode: rawCode,
        });
      }

      const data: any = await response.json();
      if (data?.status !== 1 || !data?.product) {
        return res.status(404).json({
          error: `Barcode ${rawCode} is not yet listed in Open Food Facts.`,
          code: 'BARCODE_NOT_FOUND',
          barcode: rawCode,
        });
      }

      const p = data.product;
      const nutriments = p.nutriments || {};
      const per100g = buildOpenFoodFactsNutrients(nutriments, '_100g');
      let perServing = buildOpenFoodFactsNutrients(nutriments, '_serving');
      const servingGrams = parseServingGramsFromString(p.serving_size, p.serving_quantity);

      if (!perServing && per100g && servingGrams) {
        perServing = scaleNutrientProfile(per100g, servingGrams / 100);
      }

      const allergens = Array.isArray(p.allergens_tags)
        ? p.allergens_tags
            .map((tag: string) => String(tag).replace(/^en:/i, '').replace(/-/g, ' '))
            .filter(Boolean)
        : [];

      const productName =
        String(p.product_name || p.product_name_en || '').trim() || `Product #${rawCode}`;

      return res.json({
        success: true,
        product: {
          barcode: rawCode,
          foodName: productName,
          brand: typeof p.brands === 'string' ? p.brands : null,
          productImage: p.image_front_url || p.image_url || null,
          portionSizeLabel: p.serving_size || (servingGrams ? `${servingGrams}g serving` : '100g'),
          estimatedWeightGrams: servingGrams || 100,
          per100g,
          perServing: perServing || per100g,
          ingredientsText: p.ingredients_text || p.ingredients_text_en || null,
          allergens,
          nutriScore:
            typeof (p.nutriscore_grade || p.nutrition_grades) === 'string'
              ? String(p.nutriscore_grade || p.nutrition_grades).toUpperCase()
              : null,
          novaGroup:
            typeof p.nova_group === 'number' && p.nova_group >= 1 && p.nova_group <= 4
              ? p.nova_group
              : null,
          sourceLabel: 'Open Food Facts Database',
        },
      });
    } catch (err: any) {
      console.error('Open Food Facts lookup error:', err?.message);
      return res.status(502).json({
        error: 'Unable to reach Open Food Facts right now. Try scanning the nutrition label instead.',
        code: 'OFF_UNREACHABLE',
      });
    }
  });

  // 5. OPEN FOOD FACTS PRODUCT SEARCH FALLBACK
  app.get('/api/food/search', createRateLimiter(30, 60 * 1000), async (req, res) => {
    const queryStr = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (queryStr.length < 2) {
      return res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    }

    try {
      const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        queryStr
      )}&search_simple=1&action=process&json=1&page_size=12&fields=${encodeURIComponent(
        OFF_FIELDS
      )}`;

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'AmazeTrackNutrition/1.0 (https://amazetrack.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return res.status(502).json({ error: 'Open Food Facts search failed.' });
      }

      const data: any = await response.json();
      const products = Array.isArray(data?.products)
        ? data.products
            .filter((p: any) => p?.product_name || p?.product_name_en)
            .map((p: any) => {
              const per100g = buildOpenFoodFactsNutrients(p.nutriments || {}, '_100g');
              const servingGrams = parseServingGramsFromString(p.serving_size, p.serving_quantity);
              const perServing =
                buildOpenFoodFactsNutrients(p.nutriments || {}, '_serving') ||
                (per100g && servingGrams ? scaleNutrientProfile(per100g, servingGrams / 100) : per100g);
              const allergens = Array.isArray(p.allergens_tags)
                ? p.allergens_tags
                    .map((t: string) => String(t).replace(/^en:/i, '').replace(/-/g, ' '))
                    .filter(Boolean)
                : [];
              return {
                barcode: String(p.code || ''),
                foodName: String(p.product_name || p.product_name_en || '').trim(),
                brand: typeof p.brands === 'string' ? p.brands : null,
                productImage: p.image_front_url || p.image_url || null,
                portionSizeLabel:
                  p.serving_size || (servingGrams ? `${servingGrams}g serving` : '100g'),
                estimatedWeightGrams: servingGrams || 100,
                per100g,
                perServing,
                ingredientsText: p.ingredients_text || p.ingredients_text_en || null,
                allergens,
                nutriScore:
                  typeof (p.nutriscore_grade || p.nutrition_grades) === 'string'
                    ? String(p.nutriscore_grade || p.nutrition_grades).toUpperCase()
                    : null,
                novaGroup:
                  typeof p.nova_group === 'number' && p.nova_group >= 1 && p.nova_group <= 4
                    ? p.nova_group
                    : null,
                sourceLabel: 'Open Food Facts Database',
              };
            })
            .slice(0, 10)
        : [];

      return res.json({ success: true, products });
    } catch (err: any) {
      return res.status(502).json({
        error: 'Could not search Open Food Facts right now.',
      });
    }
  });

  // 6. AI PERSONALIZED RECIPE & MEAL RECOMMENDATIONS (from verified catalog recipes)
  app.post(
    '/api/food/recommend-recipes',
    largeJsonParser,
    createRateLimiter(20, 60 * 1000),
    async (req, res) => {
      if (!ai) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
          code: 'API_KEY_MISSING',
          requiresApiKey: true,
        });
      }

      const body = req.body || {};
      const catalogSummaries = Array.isArray(body.catalogSummaries)
        ? body.catalogSummaries.slice(0, 120)
        : [];
      if (catalogSummaries.length === 0) {
        return res.status(400).json({ error: 'catalogSummaries are required.' });
      }

      const availableIngredients =
        typeof body.availableIngredients === 'string'
          ? body.availableIngredients.trim().slice(0, 200)
          : '';
      const dietaryFilter =
        typeof body.dietaryFilter === 'string' ? body.dietaryFilter.slice(0, 20) : 'all';
      const userGoal = typeof body.userGoal === 'string' ? body.userGoal.slice(0, 60) : '';
      const calorieTarget = Number(body.calorieTarget) || 2200;
      const proteinTargetG = Number(body.proteinTargetG) || 110;
      const caloriesLogged = Number(body.caloriesLogged) || 0;
      const proteinLoggedG = Number(body.proteinLoggedG) || 0;
      const recentScans = Array.isArray(body.recentScans)
        ? body.recentScans.slice(0, 5).map(String)
        : [];

      const remainingCalories = Math.max(0, calorieTarget - caloriesLogged);
      const remainingProtein = Math.max(0, proteinTargetG - proteinLoggedG);

      try {
        const recSchema = {
          type: 'object',
          properties: {
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  recipeId: { type: 'string' },
                  reason: { type: 'string' },
                  bestTiming: { type: 'string' },
                },
                required: ['recipeId', 'reason', 'bestTiming'],
              },
            },
          },
          required: ['recommendations'],
        };

        const prompt = `Pick the 5 best recipes strictly by their exact "id" from the verified catalog list below.

ATHLETE DAILY NUTRITION CONTEXT:
- Primary Fitness Goal: ${userGoal || 'General Fitness'}
- Daily Targets: ${calorieTarget} kcal, ${proteinTargetG}g protein
- Logged So Far Today: ${caloriesLogged} kcal, ${proteinLoggedG}g protein
- Remaining Budget Today: ${remainingCalories} kcal, ${remainingProtein}g protein
- Dietary Filter: ${dietaryFilter}
${availableIngredients ? `- Available Ingredients at Home: ${availableIngredients}` : ''}
${recentScans.length > 0 ? `- Recent Food Scans: ${recentScans.join(', ')}` : ''}

CATALOG RECIPES (pick ONLY IDs from this list):
${JSON.stringify(catalogSummaries)}

Return exactly 5 recommendations explaining why each fits the remaining macro/calorie budget, fitness goal, and any available ingredients.`;

        const recKey = sha256(
          `${dietaryFilter}|${availableIngredients.toLowerCase()}|${userGoal}|${remainingCalories}|${remainingProtein}`
        );
        const cachedRecs = cacheGet<any[]>(recipeRecCache, recKey);
        if (cachedRecs) {
          return res.json({ success: true, recommendations: cachedRecs });
        }

        const interaction = await createFastInteraction(ai, {
          system_instruction:
            'You are a sports nutrition meal planner. Select ONLY recipeId values that exist verbatim in the supplied catalog.',
          input: prompt,
          schema: recSchema as any,
        });

        const parsed = extractJsonObject(interaction.output_text || '{}');
        const validIds = new Set(catalogSummaries.map((c: any) => String(c.id)));
        const recommendations = Array.isArray(parsed?.recommendations)
          ? parsed.recommendations
              .filter((r: any) => validIds.has(String(r?.recipeId)))
              .slice(0, 5)
              .map((r: any) => ({
                recipeId: String(r.recipeId),
                reason: String(r.reason || 'Matches your daily macro target.'),
                bestTiming: String(r.bestTiming || 'Anytime meal'),
              }))
          : [];

        if (recommendations.length > 0) {
          cacheSet(recipeRecCache, recKey, recommendations);
        }
        return res.json({ success: true, recommendations });
      } catch (err: any) {
        return handleAiError(res, err, 'Could not generate recipe recommendations.');
      }
    }
  );
}
