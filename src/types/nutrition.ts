export type ScanMethod = 'camera' | 'barcode' | 'label' | 'manual' | 'recipe';

export type NutritionSourceType =
  | 'open_food_facts'
  | 'label_ocr'
  | 'nutrition_db_ai'
  | 'recipe_db'
  | 'manual'
  | 'on_device_tfjs'
  | 'offline_tesseract_ocr'
  | 'offline_cache';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'measured';

export interface NutrientProfile {
  calories: number | null; // kcal
  energyKj: number | null; // kJ
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fibreG: number | null;
  sugarG: number | null;
  addedSugarG?: number | null;
  saturatedFatG: number | null;
  transFatG?: number | null;
  sodiumMg: number | null;
  potassiumMg: number | null;
  calciumMg: number | null;
  ironMg: number | null;
  vitaminCMg?: number | null;
}

export interface RecognizedIngredient {
  name: string;
  estimatedGrams: number;
  refId?: string | null;
  matchedDbName?: string | null;
  source: 'database' | 'ai_estimated';
  calories?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  fibreG?: number | null;
}

export type EatRecommendation = 'Eat It' | 'Eat in Moderation' | "Don't Eat";

export interface FoodAiInsights {
  eatRecommendation?: EatRecommendation;
  calorieSummary?: string;
  recommendationReason?: string;
  betterAlternative?: string;
  overallQuality: string;
  qualityRating: 'Optimal' | 'Balanced' | 'Moderate' | 'Indulgent';
  proteinAssessment?: string;
  fibreAssessment?: string;
  carbAssessment?: string;
  sugarAndFatAssessment?: string;
  weightLossFit?: string;
  muscleBuildingFit?: string;
  workoutTimingFit: string;
  benefits: string[];
  disadvantages: string[];
  improvementSuggestions: string[];
  practicalSummary?: string;
  disclaimer: string;
}

export interface FoodScanAnalysis {
  id: string;
  foodName: string;
  category: string;
  cuisine?: string;
  scanMethod: ScanMethod;
  sourceType: NutritionSourceType;
  sourceLabel: string;
  confidence: ConfidenceLevel;
  portionSizeLabel: string;
  estimatedWeightGrams: number | null;
  portionConfirmationNeeded: boolean;
  portionNotes?: string;
  ingredients: RecognizedIngredient[];
  per100g: NutrientProfile | null;
  perServing: NutrientProfile | null;
  imageDataUrl?: string | null;
  barcode?: string | null;
  brand?: string | null;
  ingredientsText?: string | null;
  allergens?: string[];
  nutriScore?: string | null;
  novaGroup?: number | null;
  aiInsights: FoodAiInsights | null;
  offlineQueued?: boolean;
  createdAt: number;
}

export interface LabelOcrExtraction {
  productName: string;
  servingSizeText: string | null;
  servingSizeGrams: number | null;
  reportedBasis: 'per_100g' | 'per_serving' | 'both' | 'unknown';
  per100g: NutrientProfile | null;
  perServing: NutrientProfile | null;
  ingredientsText: string | null;
  allergens: string[];
  confidence: ConfidenceLevel;
  notes?: string;
}

export interface FoodLogEntry {
  id: string;
  userId: string;
  dayKey: string;
  mealSlot: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  foodName: string;
  sourceType: NutritionSourceType;
  sourceLabel: string;
  servings: number;
  weightGrams: number | null;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  sugarG: number | null;
  sodiumMg: number | null;
  recipeId?: string | null;
  scanId?: string | null;
  offlineQueued?: boolean;
  createdAt: number;
}

export interface DailyNutritionTargets {
  calorieTarget: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
  fibreTargetG: number;
  bmr: number;
  tdee: number;
  primaryGoalLabel: string;
}

export type RecipeCategory =
  | 'Protein Rich'
  | 'Weight Loss'
  | 'Cutting'
  | 'Weight Gain'
  | 'High Fibre'
  | 'Breakfast'
  | 'Lunch'
  | 'Dinner'
  | 'Snacks'
  | 'Drinks & Shakes'
  | 'Vegetarian'
  | 'Non-Vegetarian'
  | 'Indian'
  | 'International';

export interface RecipeIngredientItem {
  name: string;
  quantityText: string;
  refId: string;
  grams: number;
}

export interface HealthyRecipe {
  id: string;
  name: string;
  description: string;
  cuisine:
    | 'South Indian'
    | 'North Indian'
    | 'Mediterranean'
    | 'Asian'
    | 'Continental'
    | 'Mexican';
  isVegetarian: boolean;
  mealType: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Smoothie & Drink';
  categories: RecipeCategory[];
  prepTimeMin: number;
  cookTimeMin: number;
  difficulty: 'Easy' | 'Medium' | 'Chef';
  servings: number;
  totalWeightGrams: number;
  ingredients: RecipeIngredientItem[];
  instructions: string[];
  perServing: NutrientProfile;
  per100g: NutrientProfile;
  visualArchetype:
    | 'dosa'
    | 'idli'
    | 'thali'
    | 'curry_bowl'
    | 'skillet_egg'
    | 'grilled_plate'
    | 'grain_bowl'
    | 'smoothie'
    | 'snack_plate'
    | 'wrap_roti'
    | 'salad_bowl'
    | 'oats_bowl';
  heroPhotoKey?:
    | 'south_indian_dosa'
    | 'north_indian_thali'
    | 'protein_grilled_plate'
    | 'healthy_grain_bowl'
    | 'berry_protein_smoothie'
    | 'healthy_indian_snack';
  accentColors: [string, string, string];
  tags: string[];
}

export interface AiRecipeRecommendation {
  recipeId: string;
  reason: string;
  bestTiming: string;
}
