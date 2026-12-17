import type {
  DailyNutritionTargets,
  FoodScanAnalysis,
  NutrientProfile,
  RecognizedIngredient,
} from '../types/nutrition';
import { WORKOUT_GOAL_LABELS, type UserProfile, type WorkoutGoalCategory } from '../types/user';

export interface NutritionReferenceItem {
  id: string;
  name: string;
  aliases: string[];
  category: string;
  cuisine: 'Indian' | 'International' | 'Whole Food';
  typicalServingGrams: number;
  defaultPortionLabel: string;
  source: 'USDA FoodData Central' | 'IFCT (NIN India)';
  per100g: NutrientProfile;
}

function n(
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  fibreG: number,
  sugarG: number | null,
  saturatedFatG: number | null,
  sodiumMg: number | null,
  potassiumMg: number | null,
  calciumMg: number | null,
  ironMg: number | null
): NutrientProfile {
  return {
    calories: Math.round(calories * 10) / 10,
    energyKj: Math.round(calories * 4.184),
    proteinG,
    carbsG,
    fatG,
    fibreG,
    sugarG,
    addedSugarG: null,
    saturatedFatG,
    transFatG: null,
    sodiumMg,
    potassiumMg,
    calciumMg,
    ironMg,
  };
}

/**
 * Curated nutrition database grounded in USDA FoodData Central and
 * Indian Food Composition Tables (IFCT, NIN Hyderabad).
 * Every profile is strictly per 100g edible portion. Missing micronutrients are null.
 */
export const NUTRITION_REFERENCE_DB: NutritionReferenceItem[] = [
  // ================= TRADITIONAL INDIAN & SOUTH/NORTH INDIAN DISHES =================
  {
    id: 'idli',
    name: 'Steamed Idli',
    aliases: ['idli', 'idly', 'steamed idli', 'rice idli', 'mini idli'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 120,
    defaultPortionLabel: '3 medium idlis (120g)',
    source: 'IFCT (NIN India)',
    per100g: n(129, 4.1, 26.5, 0.5, 1.4, 0.4, 0.1, 220, 74, 18, 0.9),
  },
  {
    id: 'rava_idli',
    name: 'Rava Idli',
    aliases: ['rava idli', 'semolina idli', 'sooji idli'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 140,
    defaultPortionLabel: '2 rava idlis (140g)',
    source: 'IFCT (NIN India)',
    per100g: n(162, 4.4, 27.2, 3.8, 1.9, 1.2, 1.1, 310, 95, 32, 1.1),
  },
  {
    id: 'plain_dosa',
    name: 'Plain Dosa',
    aliases: ['dosa', 'plain dosa', 'sada dosa', 'roast dosa', 'paper dosa', 'neer dosa'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 110,
    defaultPortionLabel: '1 crisp dosa (110g)',
    source: 'IFCT (NIN India)',
    per100g: n(168, 4.3, 29.4, 3.6, 1.6, 0.5, 0.9, 290, 82, 22, 1.1),
  },
  {
    id: 'masala_dosa',
    name: 'Masala Dosa',
    aliases: ['masala dosa', 'mysore masala dosa', 'ghee masala dosa', 'stuffed dosa'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 masala dosa (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(178, 3.9, 27.6, 5.7, 2.2, 1.1, 1.9, 345, 195, 24, 1.2),
  },
  {
    id: 'pesarattu_dosa',
    name: 'Pesarattu (Green Moong Dosa)',
    aliases: ['pesarattu', 'moong dosa', 'green gram dosa'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 140,
    defaultPortionLabel: '2 medium pesarattu (140g)',
    source: 'IFCT (NIN India)',
    per100g: n(154, 7.6, 23.4, 3.2, 4.4, 1.1, 0.6, 270, 260, 38, 2.1),
  },
  {
    id: 'uttapam',
    name: 'Vegetable Uttapam',
    aliases: ['uttapam', 'onion uttapam', 'veg uttapam', 'oothappam'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 175,
    defaultPortionLabel: '1 thick uttapam (175g)',
    source: 'IFCT (NIN India)',
    per100g: n(148, 4.2, 25.1, 3.2, 2.1, 1.4, 0.8, 315, 132, 26, 1.0),
  },
  {
    id: 'ven_pongal',
    name: 'Ven Pongal (Khara Pongal)',
    aliases: ['pongal', 'ven pongal', 'khara pongal', 'ghee pongal'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl pongal (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(156, 4.5, 21.8, 5.6, 1.5, 0.4, 3.1, 295, 118, 20, 0.9),
  },
  {
    id: 'upma',
    name: 'Rava Upma',
    aliases: ['upma', 'rava upma', 'vegetable upma', 'sooji upma', 'uppittu'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 200,
    defaultPortionLabel: '1 bowl upma (200g)',
    source: 'IFCT (NIN India)',
    per100g: n(134, 3.6, 21.2, 3.8, 2.0, 1.1, 0.7, 320, 96, 18, 0.9),
  },
  {
    id: 'sambar',
    name: 'Lentil Vegetable Sambar',
    aliases: ['sambar', 'sambhar', 'drumstick sambar', 'tiffin sambar'],
    category: 'South Indian Lentil Stew',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 medium bowl (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(68, 3.4, 9.8, 1.6, 2.8, 1.9, 0.3, 285, 215, 28, 1.3),
  },
  {
    id: 'rasam',
    name: 'Tomato Pepper Rasam',
    aliases: ['rasam', 'tomato rasam', 'pepper rasam', 'garlic rasam'],
    category: 'South Indian Broth',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 bowl rasam (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(32, 1.1, 5.2, 0.8, 1.1, 1.7, 0.1, 275, 155, 16, 0.7),
  },
  {
    id: 'curd_rice',
    name: 'Curd Rice (Thayir Sadam)',
    aliases: ['curd rice', 'yogurt rice', 'thayir sadam', 'dahi chawal', 'baghala bath'],
    category: 'South Indian Meal',
    cuisine: 'Indian',
    typicalServingGrams: 240,
    defaultPortionLabel: '1 bowl curd rice (240g)',
    source: 'IFCT (NIN India)',
    per100g: n(118, 3.5, 19.6, 2.7, 0.4, 2.2, 1.5, 240, 110, 68, 0.3),
  },
  {
    id: 'lemon_rice',
    name: 'Lemon Rice (Chitranna)',
    aliases: ['lemon rice', 'chitranna', 'elumichai sadam'],
    category: 'South Indian Meal',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl lemon rice (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(164, 3.4, 26.8, 4.9, 1.3, 0.6, 0.7, 305, 86, 16, 0.8),
  },
  {
    id: 'medu_vada',
    name: 'Medu Vada',
    aliases: ['medu vada', 'vada', 'ulundu vadai', 'uzhunnu vada'],
    category: 'South Indian Snack',
    cuisine: 'Indian',
    typicalServingGrams: 90,
    defaultPortionLabel: '2 vadas (90g)',
    source: 'IFCT (NIN India)',
    per100g: n(278, 9.2, 26.4, 15.1, 3.8, 0.6, 2.6, 360, 290, 48, 2.3),
  },
  {
    id: 'appam',
    name: 'Fermented Rice Appam',
    aliases: ['appam', 'palappam', 'vellayappam'],
    category: 'South Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 110,
    defaultPortionLabel: '2 appams (110g)',
    source: 'IFCT (NIN India)',
    per100g: n(152, 2.6, 27.5, 3.4, 1.0, 1.9, 2.7, 210, 72, 12, 0.6),
  },
  {
    id: 'poha',
    name: 'Kanda Vegetable Poha',
    aliases: ['poha', 'kanda poha', 'flattened rice', 'avalakki'],
    category: 'Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 plate poha (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(138, 3.2, 24.1, 3.3, 1.7, 1.3, 0.5, 295, 118, 18, 2.4),
  },
  {
    id: 'besan_chilla',
    name: 'Besan Chickpea Chilla',
    aliases: ['besan chilla', 'cheela', 'chickpea pancake', 'besan cheela'],
    category: 'High Protein Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 140,
    defaultPortionLabel: '2 medium chillas (140g)',
    source: 'IFCT (NIN India)',
    per100g: n(178, 8.9, 21.4, 6.2, 4.6, 1.8, 0.9, 310, 310, 36, 2.6),
  },
  {
    id: 'moong_dal_chilla',
    name: 'Moong Dal Chilla',
    aliases: ['moong dal chilla', 'moong cheela', 'lentil crepe'],
    category: 'High Protein Indian Breakfast',
    cuisine: 'Indian',
    typicalServingGrams: 150,
    defaultPortionLabel: '2 chillas (150g)',
    source: 'IFCT (NIN India)',
    per100g: n(162, 10.2, 19.6, 4.4, 4.1, 1.2, 0.7, 285, 295, 34, 2.2),
  },
  {
    id: 'chicken_biryani',
    name: 'Chicken Biryani',
    aliases: ['chicken biryani', 'hyderabadi chicken biryani', 'dum biryani', 'biryani'],
    category: 'Indian Rice Main',
    cuisine: 'Indian',
    typicalServingGrams: 320,
    defaultPortionLabel: '1 plate (320g)',
    source: 'IFCT (NIN India)',
    per100g: n(172, 10.6, 19.2, 5.8, 1.1, 0.9, 1.7, 375, 195, 24, 1.1),
  },
  {
    id: 'veg_biryani',
    name: 'Vegetable Biryani',
    aliases: ['veg biryani', 'vegetable biryani', 'veg pulao', 'subz biryani'],
    category: 'Indian Rice Main',
    cuisine: 'Indian',
    typicalServingGrams: 300,
    defaultPortionLabel: '1 plate (300g)',
    source: 'IFCT (NIN India)',
    per100g: n(148, 3.6, 23.4, 4.4, 2.4, 1.6, 1.2, 340, 175, 28, 1.0),
  },
  {
    id: 'mutton_biryani',
    name: 'Mutton Biryani',
    aliases: ['mutton biryani', 'lamb biryani', 'goat biryani'],
    category: 'Indian Rice Main',
    cuisine: 'Indian',
    typicalServingGrams: 320,
    defaultPortionLabel: '1 plate (320g)',
    source: 'IFCT (NIN India)',
    per100g: n(194, 10.2, 18.8, 8.6, 1.0, 0.8, 3.4, 385, 205, 26, 1.5),
  },
  {
    id: 'chapati',
    name: 'Whole Wheat Chapati (Roti)',
    aliases: ['chapati', 'roti', 'phulka', 'wheat roti', 'chapathi'],
    category: 'Indian Flatbread',
    cuisine: 'Indian',
    typicalServingGrams: 75,
    defaultPortionLabel: '2 medium chapatis (75g)',
    source: 'IFCT (NIN India)',
    per100g: n(264, 8.6, 51.4, 2.6, 7.2, 1.2, 0.5, 190, 225, 30, 3.1),
  },
  {
    id: 'malabar_parotta',
    name: 'Malabar Parotta (Layered Flatbread)',
    aliases: ['parotta', 'paratha', 'malabar parotta', 'kerala parotta', 'laccha paratha'],
    category: 'Indian Flatbread',
    cuisine: 'Indian',
    typicalServingGrams: 130,
    defaultPortionLabel: '2 parottas (130g)',
    source: 'IFCT (NIN India)',
    per100g: n(318, 6.8, 43.2, 13.1, 2.3, 1.8, 5.4, 390, 95, 24, 1.4),
  },
  {
    id: 'dal_tadka',
    name: 'Yellow Dal Tadka',
    aliases: ['dal', 'dal tadka', 'dal fry', 'toor dal', 'yellow dal', 'moong dal fry'],
    category: 'Indian Lentil Dish',
    cuisine: 'Indian',
    typicalServingGrams: 200,
    defaultPortionLabel: '1 bowl dal (200g)',
    source: 'IFCT (NIN India)',
    per100g: n(108, 5.8, 13.8, 3.2, 3.9, 1.1, 1.3, 295, 245, 24, 1.5),
  },
  {
    id: 'dal_makhani',
    name: 'Dal Makhani',
    aliases: ['dal makhani', 'black lentil curry'],
    category: 'Indian Lentil Dish',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(148, 5.6, 13.4, 7.9, 4.2, 1.8, 4.3, 355, 260, 42, 1.9),
  },
  {
    id: 'rajma',
    name: 'Rajma Masala (Kidney Bean Curry)',
    aliases: ['rajma', 'rajma masala', 'kidney bean curry'],
    category: 'Indian Legume Dish',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl rajma (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(116, 6.4, 16.5, 2.6, 5.2, 1.9, 0.5, 310, 315, 36, 2.1),
  },
  {
    id: 'chole',
    name: 'Chole / Chana Masala',
    aliases: ['chole', 'chana masala', 'chickpea curry', 'pindi chole'],
    category: 'Indian Legume Dish',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl chole (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(132, 6.1, 18.8, 3.6, 5.4, 2.3, 0.6, 330, 285, 42, 2.0),
  },
  {
    id: 'palak_paneer',
    name: 'Palak Paneer',
    aliases: ['palak paneer', 'spinach paneer', 'saag paneer'],
    category: 'Indian Vegetarian Main',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl palak paneer (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(142, 7.8, 5.4, 10.1, 2.2, 1.4, 5.4, 315, 290, 175, 2.1),
  },
  {
    id: 'paneer_tikka',
    name: 'Grilled Paneer Tikka',
    aliases: ['paneer tikka', 'tandoori paneer', 'grilled paneer'],
    category: 'High Protein Indian',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '6 pieces (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(212, 14.2, 5.8, 14.8, 1.1, 2.1, 8.2, 340, 195, 290, 0.8),
  },
  {
    id: 'paneer_butter_masala',
    name: 'Paneer Butter Masala',
    aliases: ['paneer butter masala', 'paneer makhani', 'kadai paneer', 'shahi paneer'],
    category: 'Indian Vegetarian Main',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(205, 8.4, 8.9, 15.2, 1.4, 3.9, 8.6, 380, 210, 195, 0.9),
  },
  {
    id: 'chicken_curry',
    name: 'Home-Style Chicken Curry',
    aliases: ['chicken curry', 'chicken masala', 'kadai chicken', 'chicken gravy'],
    category: 'Indian Poultry Main',
    cuisine: 'Indian',
    typicalServingGrams: 240,
    defaultPortionLabel: '1 bowl chicken curry (240g)',
    source: 'IFCT (NIN India)',
    per100g: n(148, 15.4, 4.6, 7.6, 1.1, 1.7, 2.1, 350, 275, 26, 1.2),
  },
  {
    id: 'tandoori_chicken',
    name: 'Tandoori Chicken',
    aliases: ['tandoori chicken', 'chicken tikka', 'grilled chicken tikka'],
    category: 'High Protein Indian',
    cuisine: 'Indian',
    typicalServingGrams: 200,
    defaultPortionLabel: '2 pieces / 1 plate (200g)',
    source: 'IFCT (NIN India)',
    per100g: n(168, 24.5, 2.4, 6.4, 0.4, 0.9, 1.9, 395, 315, 34, 1.3),
  },
  {
    id: 'fish_curry',
    name: 'Coastal Fish Curry',
    aliases: ['fish curry', 'meenkuzhambu', 'malabar fish curry', 'fish masala'],
    category: 'Indian Seafood Main',
    cuisine: 'Indian',
    typicalServingGrams: 220,
    defaultPortionLabel: '1 bowl fish curry (220g)',
    source: 'IFCT (NIN India)',
    per100g: n(124, 13.8, 3.9, 5.9, 0.9, 1.2, 2.4, 340, 285, 38, 1.0),
  },
  {
    id: 'veg_poriyal',
    name: 'Mixed Vegetable Poriyal / Sabzi',
    aliases: ['poriyal', 'sabzi', 'mix veg', 'vegetable stir fry', 'thoran'],
    category: 'Indian Vegetable Side',
    cuisine: 'Indian',
    typicalServingGrams: 160,
    defaultPortionLabel: '1 bowl (160g)',
    source: 'IFCT (NIN India)',
    per100g: n(82, 2.6, 10.4, 3.4, 3.6, 3.1, 1.4, 245, 265, 36, 1.2),
  },

  // ================= CORE GRAINS, FLOURS & LEGUMES (PER 100G) =================
  {
    id: 'white_rice_cooked',
    name: 'Steamed White Rice (Cooked)',
    aliases: ['rice', 'white rice', 'steamed rice', 'cooked rice', 'basmati rice'],
    category: 'Grains',
    cuisine: 'Whole Food',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 cooked cup (180g)',
    source: 'USDA FoodData Central',
    per100g: n(130, 2.7, 28.2, 0.3, 0.4, 0.1, 0.1, 1, 35, 10, 0.2),
  },
  {
    id: 'brown_rice_cooked',
    name: 'Cooked Brown Rice',
    aliases: ['brown rice', 'hand pounded rice', 'red rice cooked'],
    category: 'Whole Grains',
    cuisine: 'Whole Food',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 cooked cup (180g)',
    source: 'USDA FoodData Central',
    per100g: n(123, 2.7, 25.6, 1.0, 1.6, 0.2, 0.2, 4, 86, 10, 0.6),
  },
  {
    id: 'oats_dry',
    name: 'Rolled Oats (Dry)',
    aliases: ['oats', 'rolled oats', 'oatmeal', 'steel cut oats'],
    category: 'Whole Grains',
    cuisine: 'Whole Food',
    typicalServingGrams: 50,
    defaultPortionLabel: '1/2 cup dry (50g)',
    source: 'USDA FoodData Central',
    per100g: n(379, 13.2, 67.7, 6.5, 10.1, 1.0, 1.1, 6, 362, 52, 4.3),
  },
  {
    id: 'quinoa_cooked',
    name: 'Cooked Quinoa',
    aliases: ['quinoa', 'cooked quinoa'],
    category: 'Whole Grains',
    cuisine: 'Whole Food',
    typicalServingGrams: 160,
    defaultPortionLabel: '1 cooked cup (160g)',
    source: 'USDA FoodData Central',
    per100g: n(120, 4.4, 21.3, 1.9, 2.8, 0.9, 0.2, 7, 172, 17, 1.5),
  },
  {
    id: 'millet_ragi',
    name: 'Ragi / Finger Millet Flour',
    aliases: ['ragi', 'finger millet', 'nachni', 'millet'],
    category: 'Whole Grains',
    cuisine: 'Indian',
    typicalServingGrams: 60,
    defaultPortionLabel: '1/2 cup flour (60g)',
    source: 'IFCT (NIN India)',
    per100g: n(328, 7.2, 66.8, 1.9, 11.2, 0.6, 0.3, 5, 408, 364, 4.6),
  },
  {
    id: 'whole_wheat_flour',
    name: 'Whole Wheat Flour (Atta)',
    aliases: ['atta', 'whole wheat flour', 'wheat flour'],
    category: 'Grains & Flours',
    cuisine: 'Indian',
    typicalServingGrams: 50,
    defaultPortionLabel: '50g flour (2 rotis)',
    source: 'IFCT (NIN India)',
    per100g: n(341, 10.6, 64.2, 1.5, 11.2, 0.8, 0.3, 2, 311, 31, 4.1),
  },
  {
    id: 'whole_wheat_bread',
    name: 'Whole Wheat Bread',
    aliases: ['whole wheat bread', 'brown bread', 'multigrain bread', 'toast', 'bread'],
    category: 'Grains',
    cuisine: 'International',
    typicalServingGrams: 60,
    defaultPortionLabel: '2 slices (60g)',
    source: 'USDA FoodData Central',
    per100g: n(252, 12.3, 42.7, 3.5, 6.0, 4.3, 0.7, 450, 250, 110, 2.5),
  },
  {
    id: 'tortilla_wrap',
    name: 'Whole Wheat Tortilla Wrap',
    aliases: ['tortilla', 'wrap', 'pita bread'],
    category: 'Grains',
    cuisine: 'International',
    typicalServingGrams: 60,
    defaultPortionLabel: '1 large wrap (60g)',
    source: 'USDA FoodData Central',
    per100g: n(295, 8.8, 49.0, 7.2, 5.2, 2.5, 1.8, 520, 145, 95, 2.1),
  },
  {
    id: 'pasta_cooked',
    name: 'Whole Wheat Pasta (Cooked)',
    aliases: ['pasta', 'penne', 'spaghetti', 'noodles', 'macaroni'],
    category: 'Grains',
    cuisine: 'International',
    typicalServingGrams: 180,
    defaultPortionLabel: '1.25 cups cooked (180g)',
    source: 'USDA FoodData Central',
    per100g: n(139, 5.3, 27.6, 0.9, 3.9, 0.6, 0.2, 3, 74, 14, 1.1),
  },
  {
    id: 'moong_dal_cooked',
    name: 'Cooked Moong Dal',
    aliases: ['moong dal', 'green gram dal', 'yellow moong'],
    category: 'Legumes',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 bowl (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(105, 7.0, 19.2, 0.4, 7.6, 1.2, 0.1, 4, 266, 27, 1.4),
  },
  {
    id: 'toor_dal_cooked',
    name: 'Cooked Toor / Pigeon Pea Dal',
    aliases: ['toor dal', 'arhar dal', 'pigeon pea'],
    category: 'Legumes',
    cuisine: 'Indian',
    typicalServingGrams: 180,
    defaultPortionLabel: '1 bowl (180g)',
    source: 'IFCT (NIN India)',
    per100g: n(118, 6.8, 21.4, 0.6, 5.5, 1.1, 0.1, 5, 384, 29, 1.3),
  },
  {
    id: 'chickpeas_cooked',
    name: 'Boiled Chickpeas (Kabuli Chana)',
    aliases: ['chickpeas', 'chana', 'garbanzo', 'kala chana', 'boiled chana', 'hummus'],
    category: 'Legumes',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 cup boiled (150g)',
    source: 'USDA FoodData Central',
    per100g: n(164, 8.9, 27.4, 2.6, 7.6, 4.8, 0.3, 7, 291, 49, 2.9),
  },
  {
    id: 'black_beans_cooked',
    name: 'Cooked Black Beans',
    aliases: ['black beans', 'kidney beans boiled', 'lentils boiled'],
    category: 'Legumes',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 cup cooked (150g)',
    source: 'USDA FoodData Central',
    per100g: n(132, 8.9, 23.7, 0.5, 8.7, 0.3, 0.1, 1, 355, 27, 2.1),
  },
  {
    id: 'soya_chunks_dry',
    name: 'Soya Chunks (Textured Soy Protein, Dry)',
    aliases: ['soya chunks', 'soy chunks', 'soyabean', 'meal maker'],
    category: 'High Protein Plant',
    cuisine: 'Indian',
    typicalServingGrams: 40,
    defaultPortionLabel: '40g dry soya chunks',
    source: 'IFCT (NIN India)',
    per100g: n(345, 52.0, 33.0, 0.5, 13.0, 2.0, 0.1, 15, 1400, 350, 20.0),
  },
  {
    id: 'sprouts_moong',
    name: 'Moong Bean Sprouts',
    aliases: ['sprouts', 'moong sprouts', 'sprouted moong'],
    category: 'High Protein Plant',
    cuisine: 'Indian',
    typicalServingGrams: 100,
    defaultPortionLabel: '1 cup sprouts (100g)',
    source: 'USDA FoodData Central',
    per100g: n(62, 6.1, 11.4, 0.4, 3.2, 2.8, 0.1, 8, 210, 22, 1.4),
  },

  // ================= LEAN PROTEINS, DAIRY & EGGS =================
  {
    id: 'chicken_breast_cooked',
    name: 'Grilled Chicken Breast',
    aliases: ['chicken breast', 'grilled chicken', 'roasted chicken', 'chicken'],
    category: 'Poultry',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 medium fillet (150g)',
    source: 'USDA FoodData Central',
    per100g: n(165, 31.0, 0.0, 3.6, 0.0, 0.0, 1.0, 74, 256, 15, 1.0),
  },
  {
    id: 'turkey_breast_cooked',
    name: 'Roasted Turkey Breast',
    aliases: ['turkey', 'turkey breast'],
    category: 'Poultry',
    cuisine: 'Whole Food',
    typicalServingGrams: 140,
    defaultPortionLabel: '140g serving',
    source: 'USDA FoodData Central',
    per100g: n(147, 30.1, 0.1, 2.1, 0.0, 0.0, 0.6, 98, 249, 14, 0.9),
  },
  {
    id: 'salmon_cooked',
    name: 'Grilled / Baked Salmon',
    aliases: ['salmon', 'grilled salmon', 'atlantic salmon'],
    category: 'Seafood',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 salmon fillet (150g)',
    source: 'USDA FoodData Central',
    per100g: n(206, 22.1, 0.0, 12.4, 0.0, 0.0, 2.5, 61, 384, 15, 0.3),
  },
  {
    id: 'grilled_fish_white',
    name: 'Grilled White Fish (Tilapia / Rohu / Cod)',
    aliases: ['fish', 'grilled fish', 'tilapia', 'rohu', 'cod', 'pomfret', 'seer fish', 'surmai'],
    category: 'Seafood',
    cuisine: 'Whole Food',
    typicalServingGrams: 160,
    defaultPortionLabel: '1 fish fillet (160g)',
    source: 'USDA FoodData Central',
    per100g: n(128, 26.1, 0.0, 2.7, 0.0, 0.0, 0.9, 56, 380, 14, 0.7),
  },
  {
    id: 'tuna_water',
    name: 'Skipjack / Yellowfin Tuna',
    aliases: ['tuna', 'canned tuna'],
    category: 'Seafood',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '1 drained can (120g)',
    source: 'USDA FoodData Central',
    per100g: n(116, 25.5, 0.0, 0.8, 0.0, 0.0, 0.2, 50, 237, 17, 1.5),
  },
  {
    id: 'prawns_cooked',
    name: 'Steamed / Grilled Prawns (Shrimp)',
    aliases: ['prawns', 'shrimp', 'jhinga'],
    category: 'Seafood',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '120g prawns',
    source: 'USDA FoodData Central',
    per100g: n(99, 24.0, 0.2, 0.3, 0.0, 0.0, 0.1, 111, 259, 70, 0.5),
  },
  {
    id: 'whole_egg_cooked',
    name: 'Boiled / Poached Egg',
    aliases: ['egg', 'eggs', 'boiled egg', 'omelette', 'omelet', 'scrambled eggs', 'fried egg'],
    category: 'Eggs',
    cuisine: 'Whole Food',
    typicalServingGrams: 100,
    defaultPortionLabel: '2 large eggs (100g)',
    source: 'USDA FoodData Central',
    per100g: n(155, 12.6, 1.1, 10.6, 0.0, 1.1, 3.3, 124, 126, 50, 1.2),
  },
  {
    id: 'egg_white',
    name: 'Egg Whites (Cooked)',
    aliases: ['egg white', 'egg whites'],
    category: 'Eggs',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '4 egg whites (120g)',
    source: 'USDA FoodData Central',
    per100g: n(52, 10.9, 0.7, 0.2, 0.0, 0.7, 0.0, 166, 163, 7, 0.1),
  },
  {
    id: 'paneer_fresh',
    name: 'Fresh Paneer (Indian Cottage Cheese)',
    aliases: ['paneer', 'cottage cheese indian', 'malai paneer'],
    category: 'Dairy Protein',
    cuisine: 'Indian',
    typicalServingGrams: 100,
    defaultPortionLabel: '100g paneer cubes',
    source: 'IFCT (NIN India)',
    per100g: n(265, 18.3, 1.2, 20.8, 0.0, 0.5, 13.0, 28, 120, 480, 0.2),
  },
  {
    id: 'tofu_firm',
    name: 'Firm Tofu',
    aliases: ['tofu', 'soya paneer', 'bean curd'],
    category: 'High Protein Plant',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '120g firm tofu',
    source: 'USDA FoodData Central',
    per100g: n(144, 15.8, 2.8, 8.7, 2.3, 0.6, 1.3, 14, 237, 350, 2.7),
  },
  {
    id: 'greek_yogurt_lowfat',
    name: 'Plain Low-Fat Greek Yogurt',
    aliases: ['greek yogurt', 'hung curd', 'strained yogurt'],
    category: 'Dairy Protein',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 cup (150g)',
    source: 'USDA FoodData Central',
    per100g: n(73, 10.0, 3.9, 1.9, 0.0, 3.6, 1.2, 34, 141, 115, 0.1),
  },
  {
    id: 'curd_dahi',
    name: 'Plain Curd (Dahi / Yogurt)',
    aliases: ['curd', 'dahi', 'yogurt', 'yoghurt'],
    category: 'Dairy',
    cuisine: 'Indian',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 bowl curd (150g)',
    source: 'IFCT (NIN India)',
    per100g: n(61, 3.5, 4.7, 3.3, 0.0, 4.7, 2.1, 46, 155, 121, 0.1),
  },
  {
    id: 'skim_milk',
    name: 'Low-Fat Milk / Toned Milk',
    aliases: ['milk', 'toned milk', 'skim milk', 'almond milk', 'soy milk'],
    category: 'Dairy',
    cuisine: 'Whole Food',
    typicalServingGrams: 240,
    defaultPortionLabel: '1 glass (240ml)',
    source: 'USDA FoodData Central',
    per100g: n(42, 3.4, 5.0, 1.0, 0.0, 5.0, 0.6, 44, 150, 125, 0.0),
  },
  {
    id: 'whey_protein',
    name: 'Whey Protein Isolate Powder',
    aliases: ['whey protein', 'protein powder', 'protein shake'],
    category: 'Sports Nutrition',
    cuisine: 'Whole Food',
    typicalServingGrams: 30,
    defaultPortionLabel: '1 scoop (30g)',
    source: 'USDA FoodData Central',
    per100g: n(375, 82.0, 6.0, 2.5, 0.5, 3.0, 1.2, 220, 480, 360, 1.2),
  },
  {
    id: 'feta_cheese',
    name: 'Feta / Light Cheese',
    aliases: ['feta', 'cheese', 'mozzarella', 'cheddar'],
    category: 'Dairy',
    cuisine: 'International',
    typicalServingGrams: 30,
    defaultPortionLabel: '30g crumbled',
    source: 'USDA FoodData Central',
    per100g: n(264, 14.2, 4.1, 21.3, 0.0, 4.1, 14.9, 917, 62, 493, 0.7),
  },

  // ================= VEGETABLES & SALAD GREENS =================
  {
    id: 'potato_boiled',
    name: 'Potato (Boiled / Roasted)',
    aliases: ['potato', 'aloo', 'mashed potato', 'french fries'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 medium potato (150g)',
    source: 'USDA FoodData Central',
    per100g: n(87, 1.9, 20.1, 0.1, 1.8, 0.9, 0.0, 4, 379, 5, 0.3),
  },
  {
    id: 'sweet_potato_cooked',
    name: 'Sweet Potato (Baked / Boiled)',
    aliases: ['sweet potato', 'shakarkandi'],
    category: 'Root Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 medium sweet potato (150g)',
    source: 'USDA FoodData Central',
    per100g: n(90, 2.0, 20.7, 0.2, 3.3, 6.5, 0.0, 36, 475, 38, 0.7),
  },
  {
    id: 'spinach',
    name: 'Fresh Spinach (Palak)',
    aliases: ['spinach', 'palak', 'greens', 'lettuce', 'kale'],
    category: 'Leafy Greens',
    cuisine: 'Whole Food',
    typicalServingGrams: 80,
    defaultPortionLabel: '2 cups raw / 80g',
    source: 'USDA FoodData Central',
    per100g: n(23, 2.9, 3.6, 0.4, 2.2, 0.4, 0.1, 79, 558, 99, 2.7),
  },
  {
    id: 'broccoli',
    name: 'Steamed / Roasted Broccoli',
    aliases: ['broccoli'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '1.5 cups florets (120g)',
    source: 'USDA FoodData Central',
    per100g: n(35, 2.4, 7.2, 0.4, 3.3, 1.4, 0.1, 41, 293, 40, 0.7),
  },
  {
    id: 'cauliflower',
    name: 'Cauliflower (Gobi)',
    aliases: ['cauliflower', 'gobi'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 120,
    defaultPortionLabel: '1.5 cups florets (120g)',
    source: 'USDA FoodData Central',
    per100g: n(25, 1.9, 5.0, 0.3, 2.0, 1.9, 0.1, 30, 299, 22, 0.4),
  },
  {
    id: 'tomato',
    name: 'Fresh Tomato',
    aliases: ['tomato', 'tomatoes'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 100,
    defaultPortionLabel: '1 medium tomato (100g)',
    source: 'USDA FoodData Central',
    per100g: n(18, 0.9, 3.9, 0.2, 1.2, 2.6, 0.0, 5, 237, 10, 0.3),
  },
  {
    id: 'onion',
    name: 'Red / Yellow Onion',
    aliases: ['onion', 'onions', 'pyaz'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 75,
    defaultPortionLabel: '1 small onion (75g)',
    source: 'USDA FoodData Central',
    per100g: n(40, 1.1, 9.3, 0.1, 1.7, 4.2, 0.0, 4, 146, 23, 0.2),
  },
  {
    id: 'carrot',
    name: 'Carrots',
    aliases: ['carrot', 'carrots', 'gajar'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 80,
    defaultPortionLabel: '1 medium carrot (80g)',
    source: 'USDA FoodData Central',
    per100g: n(41, 0.9, 9.6, 0.2, 2.8, 4.7, 0.0, 69, 320, 33, 0.3),
  },
  {
    id: 'cucumber',
    name: 'Cucumber',
    aliases: ['cucumber', 'kheera'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 100,
    defaultPortionLabel: '1/2 cucumber (100g)',
    source: 'USDA FoodData Central',
    per100g: n(15, 0.7, 3.6, 0.1, 0.5, 1.7, 0.0, 2, 147, 16, 0.3),
  },
  {
    id: 'bell_pepper',
    name: 'Bell Peppers (Capsicum)',
    aliases: ['bell pepper', 'capsicum', 'shimla mirch'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 90,
    defaultPortionLabel: '1 medium pepper (90g)',
    source: 'USDA FoodData Central',
    per100g: n(31, 1.0, 6.0, 0.3, 2.1, 4.2, 0.1, 4, 211, 7, 0.4),
  },
  {
    id: 'green_peas',
    name: 'Green Peas (Matar)',
    aliases: ['peas', 'green peas', 'matar'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 80,
    defaultPortionLabel: '1/2 cup peas (80g)',
    source: 'USDA FoodData Central',
    per100g: n(81, 5.4, 14.5, 0.4, 5.7, 5.7, 0.1, 5, 244, 25, 1.5),
  },
  {
    id: 'mushrooms',
    name: 'Button Mushrooms',
    aliases: ['mushroom', 'mushrooms'],
    category: 'Vegetables',
    cuisine: 'Whole Food',
    typicalServingGrams: 90,
    defaultPortionLabel: '1 cup sliced (90g)',
    source: 'USDA FoodData Central',
    per100g: n(22, 3.1, 3.3, 0.3, 1.0, 2.0, 0.1, 5, 318, 3, 0.5),
  },
  {
    id: 'okra',
    name: 'Okra (Bhindi)',
    aliases: ['okra', 'bhindi', 'ladies finger'],
    category: 'Vegetables',
    cuisine: 'Indian',
    typicalServingGrams: 100,
    defaultPortionLabel: '1 cup (100g)',
    source: 'IFCT (NIN India)',
    per100g: n(33, 1.9, 7.5, 0.2, 3.2, 1.5, 0.0, 7, 299, 82, 0.6),
  },
  {
    id: 'mixed_salad_greens',
    name: 'Fresh Garden Salad Mix',
    aliases: ['salad', 'green salad', 'mixed greens', 'vegetable salad'],
    category: 'Salads',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 bowl salad (150g)',
    source: 'USDA FoodData Central',
    per100g: n(22, 1.4, 4.1, 0.3, 2.1, 1.9, 0.0, 24, 245, 28, 0.8),
  },

  // ================= FRUITS, NUTS, SEEDS & HEALTHY FATS =================
  {
    id: 'banana',
    name: 'Ripe Banana',
    aliases: ['banana', 'bananas'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 118,
    defaultPortionLabel: '1 medium banana (118g)',
    source: 'USDA FoodData Central',
    per100g: n(89, 1.1, 22.8, 0.3, 2.6, 12.2, 0.1, 1, 358, 5, 0.3),
  },
  {
    id: 'apple',
    name: 'Fresh Apple',
    aliases: ['apple', 'apples'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 160,
    defaultPortionLabel: '1 medium apple (160g)',
    source: 'USDA FoodData Central',
    per100g: n(52, 0.3, 13.8, 0.2, 2.4, 10.4, 0.0, 1, 107, 6, 0.1),
  },
  {
    id: 'berries_mixed',
    name: 'Mixed Berries (Blueberry / Strawberry)',
    aliases: ['berries', 'blueberry', 'strawberry', 'raspberry', 'mixed berries'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 100,
    defaultPortionLabel: '3/4 cup berries (100g)',
    source: 'USDA FoodData Central',
    per100g: n(48, 0.8, 11.4, 0.4, 3.2, 7.6, 0.0, 1, 145, 14, 0.4),
  },
  {
    id: 'mango',
    name: 'Fresh Mango',
    aliases: ['mango', 'mangoes'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 cup cubed (150g)',
    source: 'USDA FoodData Central',
    per100g: n(60, 0.8, 15.0, 0.4, 1.6, 13.7, 0.1, 1, 168, 11, 0.2),
  },
  {
    id: 'pomegranate',
    name: 'Pomegranate Arils',
    aliases: ['pomegranate', 'anar'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 100,
    defaultPortionLabel: '1/2 cup arils (100g)',
    source: 'USDA FoodData Central',
    per100g: n(83, 1.7, 18.7, 1.2, 4.0, 13.7, 0.1, 3, 236, 10, 0.3),
  },
  {
    id: 'papaya',
    name: 'Fresh Papaya',
    aliases: ['papaya'],
    category: 'Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 150,
    defaultPortionLabel: '1 cup papaya (150g)',
    source: 'USDA FoodData Central',
    per100g: n(43, 0.5, 10.8, 0.3, 1.7, 7.8, 0.1, 8, 182, 20, 0.3),
  },
  {
    id: 'avocado',
    name: 'Fresh Avocado',
    aliases: ['avocado'],
    category: 'Healthy Fats & Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 75,
    defaultPortionLabel: '1/2 medium avocado (75g)',
    source: 'USDA FoodData Central',
    per100g: n(160, 2.0, 8.5, 14.7, 6.7, 0.7, 2.1, 7, 485, 12, 0.6),
  },
  {
    id: 'dates',
    name: 'Medjool Dates',
    aliases: ['dates', 'khajoor'],
    category: 'Dried Fruits',
    cuisine: 'Whole Food',
    typicalServingGrams: 30,
    defaultPortionLabel: '2 dates (30g)',
    source: 'USDA FoodData Central',
    per100g: n(277, 1.8, 75.0, 0.2, 6.7, 66.5, 0.0, 1, 696, 64, 0.9),
  },
  {
    id: 'almonds',
    name: 'Raw / Roasted Almonds',
    aliases: ['almond', 'almonds', 'badam'],
    category: 'Nuts & Seeds',
    cuisine: 'Whole Food',
    typicalServingGrams: 28,
    defaultPortionLabel: '23 almonds (28g)',
    source: 'USDA FoodData Central',
    per100g: n(579, 21.2, 21.6, 49.9, 12.5, 4.4, 3.8, 1, 733, 269, 3.7),
  },
  {
    id: 'peanuts',
    name: 'Roasted Peanuts',
    aliases: ['peanuts', 'groundnuts', 'moongphali'],
    category: 'Nuts & Seeds',
    cuisine: 'Whole Food',
    typicalServingGrams: 30,
    defaultPortionLabel: '30g handful',
    source: 'USDA FoodData Central',
    per100g: n(585, 23.7, 21.3, 49.7, 8.0, 4.2, 6.9, 18, 658, 54, 1.6),
  },
  {
    id: 'peanut_butter',
    name: 'Natural Peanut Butter',
    aliases: ['peanut butter', 'almond butter'],
    category: 'Nut Butters',
    cuisine: 'Whole Food',
    typicalServingGrams: 20,
    defaultPortionLabel: '1 tbsp (20g)',
    source: 'USDA FoodData Central',
    per100g: n(588, 25.1, 20.0, 50.4, 6.0, 9.2, 10.3, 17, 649, 43, 1.9),
  },
  {
    id: 'walnuts',
    name: 'Walnuts',
    aliases: ['walnut', 'walnuts', 'akhrot'],
    category: 'Nuts & Seeds',
    cuisine: 'Whole Food',
    typicalServingGrams: 28,
    defaultPortionLabel: '7 walnut halves (28g)',
    source: 'USDA FoodData Central',
    per100g: n(654, 15.2, 13.7, 65.2, 6.7, 2.6, 6.1, 2, 441, 98, 2.9),
  },
  {
    id: 'chia_seeds',
    name: 'Chia Seeds',
    aliases: ['chia', 'chia seeds', 'flax seeds', 'pumpkin seeds'],
    category: 'Nuts & Seeds',
    cuisine: 'Whole Food',
    typicalServingGrams: 15,
    defaultPortionLabel: '1 tbsp (15g)',
    source: 'USDA FoodData Central',
    per100g: n(486, 16.5, 42.1, 30.7, 34.4, 0.0, 3.3, 16, 407, 631, 7.7),
  },
  {
    id: 'olive_oil',
    name: 'Extra Virgin Olive Oil / Cooking Oil',
    aliases: ['olive oil', 'cooking oil', 'oil', 'sesame oil', 'coconut oil'],
    category: 'Fats & Oils',
    cuisine: 'Whole Food',
    typicalServingGrams: 10,
    defaultPortionLabel: '2 tsp (10g)',
    source: 'USDA FoodData Central',
    per100g: n(884, 0.0, 0.0, 100.0, 0.0, 0.0, 13.8, 2, 1, 1, 0.6),
  },
  {
    id: 'ghee',
    name: 'Clarified Butter (Ghee)',
    aliases: ['ghee', 'butter'],
    category: 'Fats & Oils',
    cuisine: 'Indian',
    typicalServingGrams: 10,
    defaultPortionLabel: '2 tsp (10g)',
    source: 'IFCT (NIN India)',
    per100g: n(876, 0.3, 0.0, 99.5, 0.0, 0.0, 61.9, 2, 5, 4, 0.0),
  },
  {
    id: 'honey',
    name: 'Raw Honey / Jaggery Syrup',
    aliases: ['honey', 'jaggery', 'maple syrup'],
    category: 'Natural Sweeteners',
    cuisine: 'Whole Food',
    typicalServingGrams: 15,
    defaultPortionLabel: '1 tbsp (15g)',
    source: 'USDA FoodData Central',
    per100g: n(304, 0.3, 82.4, 0.0, 0.2, 82.1, 0.0, 4, 52, 6, 0.4),
  },
  {
    id: 'cocoa_powder',
    name: 'Unsweetened Cocoa Powder',
    aliases: ['cocoa', 'dark chocolate', 'cacao'],
    category: 'Pantry',
    cuisine: 'Whole Food',
    typicalServingGrams: 10,
    defaultPortionLabel: '1.5 tbsp (10g)',
    source: 'USDA FoodData Central',
    per100g: n(228, 19.6, 57.9, 13.7, 37.0, 1.8, 8.1, 21, 1524, 128, 13.9),
  },
  {
    id: 'coconut_chutney',
    name: 'Fresh Coconut Chutney',
    aliases: ['coconut chutney', 'chutney', 'coconut', 'mint chutney'],
    category: 'Indian Condiment',
    cuisine: 'Indian',
    typicalServingGrams: 50,
    defaultPortionLabel: '3 tbsp (50g)',
    source: 'IFCT (NIN India)',
    per100g: n(178, 3.1, 8.4, 15.2, 4.4, 2.2, 13.1, 290, 195, 18, 1.2),
  },
  {
    id: 'makhana',
    name: 'Roasted Fox Nuts (Makhana)',
    aliases: ['makhana', 'fox nuts', 'lotus seeds'],
    category: 'Healthy Indian Snack',
    cuisine: 'Indian',
    typicalServingGrams: 30,
    defaultPortionLabel: '1 bowl roasted (30g)',
    source: 'IFCT (NIN India)',
    per100g: n(347, 9.7, 76.9, 0.1, 14.5, 0.5, 0.0, 14, 500, 60, 1.4),
  },
  {
    id: 'edamame',
    name: 'Steamed Edamame',
    aliases: ['edamame', 'soybeans'],
    category: 'High Protein Plant',
    cuisine: 'International',
    typicalServingGrams: 100,
    defaultPortionLabel: '2/3 cup shelled (100g)',
    source: 'USDA FoodData Central',
    per100g: n(121, 11.9, 8.9, 5.2, 5.2, 2.2, 0.6, 6, 436, 63, 2.3),
  },
  {
    id: 'lemon_spices',
    name: 'Herbs, Spices & Lemon Dressing',
    aliases: ['lemon', 'spices', 'masala', 'garlic', 'ginger', 'coriander', 'turmeric', 'salt'],
    category: 'Seasoning',
    cuisine: 'Whole Food',
    typicalServingGrams: 15,
    defaultPortionLabel: '1 tbsp seasoning (15g)',
    source: 'USDA FoodData Central',
    per100g: n(45, 1.2, 9.5, 0.4, 1.5, 2.0, 0.0, 650, 160, 20, 0.8),
  },
];

const REFERENCE_MAP = new Map<string, NutritionReferenceItem>(
  NUTRITION_REFERENCE_DB.map((item) => [item.id, item])
);

export function getNutritionReferenceById(id: string): NutritionReferenceItem | undefined {
  return REFERENCE_MAP.get(id);
}

/**
 * Finds the closest verified DB item for a recognized dish or ingredient string.
 */
export function matchFoodReference(queryName: string): NutritionReferenceItem | null {
  const q = String(queryName || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!q) return null;

  if (REFERENCE_MAP.has(q.replace(/\s+/g, '_'))) {
    return REFERENCE_MAP.get(q.replace(/\s+/g, '_')) || null;
  }

  let bestItem: NutritionReferenceItem | null = null;
  let bestScore = 0;

  for (const item of NUTRITION_REFERENCE_DB) {
    const terms = [item.name.toLowerCase(), ...item.aliases.map((a) => a.toLowerCase())];
    for (const term of terms) {
      if (q === term) return item;

      let score = 0;
      if (q.includes(term)) {
        score = term.length * 3 + 10;
      } else if (term.includes(q) && q.length >= 3) {
        score = q.length * 2;
      } else {
        const qWords = q.split(' ').filter((w) => w.length >= 3);
        const termWords = term.split(' ').filter((w) => w.length >= 3);
        const overlap = qWords.filter((w) => termWords.includes(w)).length;
        if (overlap > 0) {
          score = overlap * 8 - Math.abs(qWords.length - termWords.length);
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }
  }

  return bestScore >= 6 ? bestItem : null;
}

function roundNutrient(val: number | null, decimals = 1): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Scales a NutrientProfile by a multiplier while preserving null ("Unavailable") fields.
 */
export function scaleNutrientProfile(
  profile: NutrientProfile | null,
  multiplier: number
): NutrientProfile | null {
  if (!profile || !Number.isFinite(multiplier) || multiplier <= 0) return null;
  const scale = (v: number | null | undefined, decimals = 1): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? roundNutrient(v * multiplier, decimals) : null;

  const calories = scale(profile.calories, 0);
  const energyKj =
    typeof profile.energyKj === 'number' && Number.isFinite(profile.energyKj)
      ? Math.round(profile.energyKj * multiplier)
      : calories !== null
      ? Math.round(calories * 4.184)
      : null;

  return {
    calories,
    energyKj,
    proteinG: scale(profile.proteinG, 1),
    carbsG: scale(profile.carbsG, 1),
    fatG: scale(profile.fatG, 1),
    fibreG: scale(profile.fibreG, 1),
    sugarG: scale(profile.sugarG, 1),
    addedSugarG: scale(profile.addedSugarG, 1),
    saturatedFatG: scale(profile.saturatedFatG, 1),
    transFatG: scale(profile.transFatG, 1),
    sodiumMg: scale(profile.sodiumMg, 0),
    potassiumMg: scale(profile.potassiumMg, 0),
    calciumMg: scale(profile.calciumMg, 0),
    ironMg: scale(profile.ironMg, 1),
    vitaminCMg: scale(profile.vitaminCMg, 1),
  };
}

/**
 * Computes perServing & per100g NutrientProfiles strictly from ingredient gram weights
 * grounded in our USDA + IFCT reference database (falling back to AI estimates ONLY for
 * unmatched minor ingredients when explicitly provided).
 */
export function calculateNutrientsFromIngredients(
  items: Array<{
    name: string;
    grams: number;
    refId?: string | null;
    fallbackPer100g?: Partial<NutrientProfile> | null;
  }>
): {
  totalWeightGrams: number;
  perServing: NutrientProfile;
  per100g: NutrientProfile;
  recognizedIngredients: RecognizedIngredient[];
  dbMatchedWeightRatio: number;
} {
  let totalWeight = 0;
  let dbMatchedWeight = 0;

  const keys: Array<keyof NutrientProfile> = [
    'calories',
    'energyKj',
    'proteinG',
    'carbsG',
    'fatG',
    'fibreG',
    'sugarG',
    'saturatedFatG',
    'sodiumMg',
    'potassiumMg',
    'calciumMg',
    'ironMg',
  ];

  const totals: Record<string, number> = {};
  const hasValue: Record<string, boolean> = {};
  keys.forEach((k) => {
    totals[k] = 0;
    hasValue[k] = false;
  });

  const recognizedIngredients: RecognizedIngredient[] = [];

  for (const item of items) {
    const grams = Math.max(0, Number(item.grams) || 0);
    if (grams <= 0) continue;

    const ref =
      (item.refId ? getNutritionReferenceById(item.refId) : undefined) ||
      matchFoodReference(item.name);

    const per100 = ref?.per100g || item.fallbackPer100g || null;
    const factor = grams / 100;
    totalWeight += grams;

    if (ref) {
      dbMatchedWeight += grams;
    }

    if (per100) {
      for (const k of keys) {
        const val = per100[k];
        if (typeof val === 'number' && Number.isFinite(val)) {
          totals[k] += val * factor;
          hasValue[k] = true;
        }
      }
    }

    recognizedIngredients.push({
      name: item.name,
      estimatedGrams: Math.round(grams),
      refId: ref?.id || null,
      matchedDbName: ref?.name || null,
      source: ref ? 'database' : 'ai_estimated',
      calories:
        per100 && typeof per100.calories === 'number' ? Math.round(per100.calories * factor) : null,
      proteinG:
        per100 && typeof per100.proteinG === 'number'
          ? roundNutrient(per100.proteinG * factor, 1)
          : null,
      carbsG:
        per100 && typeof per100.carbsG === 'number'
          ? roundNutrient(per100.carbsG * factor, 1)
          : null,
      fatG:
        per100 && typeof per100.fatG === 'number' ? roundNutrient(per100.fatG * factor, 1) : null,
      fibreG:
        per100 && typeof per100.fibreG === 'number'
          ? roundNutrient(per100.fibreG * factor, 1)
          : null,
    });
  }

  const safeWeight = totalWeight > 0 ? totalWeight : 100;
  const perServingCalories = hasValue.calories ? Math.round(totals.calories) : null;

  const perServing: NutrientProfile = {
    calories: perServingCalories,
    energyKj: hasValue.energyKj
      ? Math.round(totals.energyKj)
      : perServingCalories !== null
      ? Math.round(perServingCalories * 4.184)
      : null,
    proteinG: hasValue.proteinG ? roundNutrient(totals.proteinG, 1) : null,
    carbsG: hasValue.carbsG ? roundNutrient(totals.carbsG, 1) : null,
    fatG: hasValue.fatG ? roundNutrient(totals.fatG, 1) : null,
    fibreG: hasValue.fibreG ? roundNutrient(totals.fibreG, 1) : null,
    sugarG: hasValue.sugarG ? roundNutrient(totals.sugarG, 1) : null,
    addedSugarG: null,
    saturatedFatG: hasValue.saturatedFatG ? roundNutrient(totals.saturatedFatG, 1) : null,
    transFatG: null,
    sodiumMg: hasValue.sodiumMg ? Math.round(totals.sodiumMg) : null,
    potassiumMg: hasValue.potassiumMg ? Math.round(totals.potassiumMg) : null,
    calciumMg: hasValue.calciumMg ? Math.round(totals.calciumMg) : null,
    ironMg: hasValue.ironMg ? roundNutrient(totals.ironMg, 1) : null,
  };

  const per100g = scaleNutrientProfile(perServing, 100 / safeWeight) || {
    calories: null,
    energyKj: null,
    proteinG: null,
    carbsG: null,
    fatG: null,
    fibreG: null,
    sugarG: null,
    addedSugarG: null,
    saturatedFatG: null,
    transFatG: null,
    sodiumMg: null,
    potassiumMg: null,
    calciumMg: null,
    ironMg: null,
  };

  return {
    totalWeightGrams: Math.round(safeWeight),
    perServing,
    per100g,
    recognizedIngredients,
    dbMatchedWeightRatio: totalWeight > 0 ? dbMatchedWeight / totalWeight : 0,
  };
}

/**
 * Calculates personalized daily calorie & macro targets from the athlete's onboarding profile
 * (age, height, weight, gender, weekly workouts, weekly mileage, and goal category).
 */
export function computeDailyNutritionTargets(
  profile?: Partial<UserProfile> | null
): DailyNutritionTargets {
  const age = Math.min(95, Math.max(13, Number(profile?.age) || 26));
  const heightCm = Math.min(230, Math.max(120, Number(profile?.height) || 172));
  const weightKg = Math.min(220, Math.max(35, Number(profile?.weight) || 68));
  const weeklyWorkouts = Math.min(14, Math.max(1, Number(profile?.weeklyWorkoutsTarget) || 4));
  const weeklyKm = Math.min(200, Math.max(0, Number(profile?.weeklyGoalKm) || 15));

  // Mifflin-St Jeor BMR
  const baseBmr = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const bmr =
    profile?.gender === 'male'
      ? baseBmr + 5
      : profile?.gender === 'female'
      ? baseBmr - 161
      : baseBmr - 78;

  // Activity multiplier derived from workouts/week + running mileage
  let activityMultiplier = 1.375;
  if (weeklyWorkouts >= 6 || weeklyKm >= 45) {
    activityMultiplier = 1.725;
  } else if (weeklyWorkouts >= 4 || weeklyKm >= 20) {
    activityMultiplier = 1.55;
  } else if (weeklyWorkouts <= 2 && weeklyKm < 8) {
    activityMultiplier = 1.3;
  }

  const tdee = Math.round(bmr * activityMultiplier);
  const goal: WorkoutGoalCategory =
    profile?.primaryGoal ||
    (Array.isArray(profile?.workoutCategories) && profile.workoutCategories[0]) ||
    'general_fitness';

  let calorieDelta = 0;
  let proteinPerKg = 1.6;
  let fatRatio = 0.27;

  switch (goal) {
    case 'weight_loss':
      calorieDelta = -400;
      proteinPerKg = 1.9;
      fatRatio = 0.28;
      break;
    case 'weight_gain':
      calorieDelta = 320;
      proteinPerKg = 1.8;
      fatRatio = 0.27;
      break;
    case 'bodybuilding':
      calorieDelta = 260;
      proteinPerKg = 2.1;
      fatRatio = 0.25;
      break;
    case 'stamina_building':
      calorieDelta = 150;
      proteinPerKg = 1.6;
      fatRatio = 0.24;
      break;
    case 'strength_conditioning':
      calorieDelta = 120;
      proteinPerKg = 1.9;
      fatRatio = 0.27;
      break;
    default:
      calorieDelta = 0;
      proteinPerKg = 1.5;
      fatRatio = 0.28;
      break;
  }

  const calorieTarget = Math.max(1300, Math.round((tdee + calorieDelta) / 10) * 10);
  const proteinTargetG = Math.max(60, Math.round(weightKg * proteinPerKg));
  const fatTargetG = Math.max(40, Math.round((calorieTarget * fatRatio) / 9));
  const remainingCal = Math.max(200, calorieTarget - proteinTargetG * 4 - fatTargetG * 9);
  const carbTargetG = Math.max(50, Math.round(remainingCal / 4));
  const fibreTargetG = Math.max(24, Math.round((calorieTarget / 1000) * 14));

  return {
    calorieTarget,
    proteinTargetG,
    carbTargetG,
    fatTargetG,
    fibreTargetG,
    bmr: Math.round(bmr),
    tdee,
    primaryGoalLabel: WORKOUT_GOAL_LABELS[goal] || 'General Fitness',
  };
}

export function searchNutritionReference(query: string, limitCount = 12): NutritionReferenceItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return NUTRITION_REFERENCE_DB.slice(0, limitCount);
  const scored: Array<{ item: NutritionReferenceItem; score: number }> = [];
  for (const item of NUTRITION_REFERENCE_DB) {
    const hay = `${item.name} ${item.aliases.join(' ')} ${item.category} ${item.cuisine}`.toLowerCase();
    if (!hay.includes(q)) continue;
    const exactStart =
      item.name.toLowerCase().startsWith(q) || item.aliases.some((a) => a.toLowerCase().startsWith(q));
    scored.push({ item, score: exactStart ? 2 : 1 });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limitCount).map((s) => s.item);
}

export function buildAnalysisFromReferenceItem(
  item: NutritionReferenceItem,
  options?: {
    weightGrams?: number | null;
    imageDataUrl?: string | null;
    sourceLabel?: string;
  }
): FoodScanAnalysis {
  const weight =
    options?.weightGrams && options.weightGrams > 0
      ? Math.round(options.weightGrams)
      : item.typicalServingGrams;
  const perServing = scaleNutrientProfile(item.per100g, weight / 100) || item.per100g;

  return {
    id: `scan_${Date.now()}`,
    foodName: item.name,
    category: item.category,
    cuisine: item.cuisine,
    scanMethod: 'camera',
    sourceType: 'nutrition_db_ai',
    sourceLabel: options?.sourceLabel || `${item.source} (${item.name})`,
    confidence: 'high',
    portionSizeLabel:
      options?.weightGrams && options.weightGrams > 0
        ? `${weight}g serving`
        : item.defaultPortionLabel,
    estimatedWeightGrams: weight,
    portionConfirmationNeeded: false,
    ingredients: [
      {
        name: item.name,
        estimatedGrams: weight,
        refId: item.id,
        matchedDbName: item.name,
        source: 'database',
        calories: perServing.calories,
        proteinG: perServing.proteinG,
        carbsG: perServing.carbsG,
        fatG: perServing.fatG,
        fibreG: perServing.fibreG,
      },
    ],
    per100g: item.per100g,
    perServing,
    imageDataUrl: options?.imageDataUrl || null,
    aiInsights: null,
    createdAt: Date.now(),
  };
}
