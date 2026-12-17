import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  HEALTHY_RECIPES,
  RECIPE_CATEGORIES,
  getRecipeById,
} from '../src/data/healthyRecipes';
import {
  buildAnalysisFromReferenceItem,
  calculateNutrientsFromIngredients,
  computeDailyNutritionTargets,
  matchFoodReference,
  scaleNutrientProfile,
  searchNutritionReference,
} from '../src/data/nutritionReferenceDb';

test('Healthy recipes catalog contains over 100 distinct verified recipes with local photos and all 14 categories', () => {
  assert.ok(
    HEALTHY_RECIPES.length >= 100,
    `Expected >= 100 recipes, got ${HEALTHY_RECIPES.length}`
  );

  const ids = new Set<string>();
  const names = new Set<string>();

  for (const recipe of HEALTHY_RECIPES) {
    assert.match(recipe.id, /^[a-zA-Z0-9_-]+$/, `Invalid Firestore doc ID: ${recipe.id}`);
    assert.ok(recipe.id.length <= 128, `Recipe ID too long: ${recipe.id}`);
    assert.ok(
      recipe.name.length >= 3 && recipe.name.length <= 120,
      `Invalid name length: ${recipe.name}`
    );
    assert.ok(!ids.has(recipe.id), `Duplicate recipe id: ${recipe.id}`);
    assert.ok(!names.has(recipe.name), `Duplicate recipe name: ${recipe.name}`);
    ids.add(recipe.id);
    names.add(recipe.name);

    assert.ok((recipe.perServing.calories ?? 0) > 0, `${recipe.id} calories must be > 0`);
    assert.ok((recipe.perServing.proteinG ?? -1) >= 0, `${recipe.id} proteinG must be >= 0`);
    assert.ok((recipe.per100g.calories ?? 0) > 0, `${recipe.id} per100g calories must be > 0`);
    assert.ok(recipe.ingredients.length >= 1, `${recipe.id} must have ingredients`);
    assert.ok(recipe.instructions.length >= 1, `${recipe.id} must have instructions`);

    assert.strictEqual(getRecipeById(recipe.id)?.id, recipe.id);

    const photoPath = path.resolve(process.cwd(), 'public', 'assets', 'recipes', `${recipe.id}.jpg`);
    assert.ok(fs.existsSync(photoPath), `Missing recipe photo file: ${photoPath}`);
    assert.ok(fs.statSync(photoPath).size > 1000, `Recipe photo too small/corrupt: ${photoPath}`);
  }

  for (const cat of RECIPE_CATEGORIES) {
    const count = HEALTHY_RECIPES.filter((r) => r.categories.includes(cat)).length;
    assert.ok(count >= 3, `Category ${cat} should have at least 3 recipes, got ${count}`);
  }
});

test('Nutrition reference DB matches Indian and international dishes accurately', () => {
  const indianFoods = ['Idli', 'Masala Dosa', 'Sambar', 'Chicken Biryani', 'Paneer Tikka'];
  for (const name of indianFoods) {
    const ref = matchFoodReference(name);
    assert.ok(ref, `Expected nutrition reference match for ${name}`);
    assert.ok((ref!.per100g.calories ?? 0) > 0);
  }

  const pipeline = calculateNutrientsFromIngredients([
    { name: 'Idli', grams: 160 },
    { name: 'Sambar', grams: 150 },
  ]);
  assert.strictEqual(pipeline.totalWeightGrams, 310);
  assert.ok((pipeline.perServing.calories ?? 0) > 200);
  assert.ok((pipeline.per100g.calories ?? 0) > 0);
  assert.strictEqual(pipeline.recognizedIngredients[0].source, 'database');
});

test('Scaling nutrient profiles preserves null values so missing micronutrients remain Unavailable', () => {
  const partialProfile = {
    calories: 200,
    energyKj: 837,
    proteinG: 10,
    carbsG: 20,
    fatG: 8,
    fibreG: 3,
    sugarG: 4,
    saturatedFatG: 2,
    sodiumMg: 150,
    potassiumMg: null,
    calciumMg: null,
    ironMg: null,
  };

  const doubled = scaleNutrientProfile(partialProfile, 2);
  assert.ok(doubled);
  assert.strictEqual(doubled.calories, 400);
  assert.strictEqual(doubled.proteinG, 20);
  assert.strictEqual(doubled.potassiumMg, null);
  assert.strictEqual(doubled.calciumMg, null);
  assert.strictEqual(doubled.ironMg, null);
});

test('Auto-calculated daily nutrition targets adapt correctly to user goals', () => {
  const baseProfile = {
    age: 28,
    height: 175,
    weight: 72,
    gender: 'male' as const,
    weeklyWorkoutsTarget: 5,
    weeklyGoalKm: 20,
  };

  const loss = computeDailyNutritionTargets({
    ...baseProfile,
    workoutCategories: ['weight_loss'],
    primaryGoal: 'weight_loss',
  });
  const muscle = computeDailyNutritionTargets({
    ...baseProfile,
    workoutCategories: ['bodybuilding'],
    primaryGoal: 'bodybuilding',
  });
  const stamina = computeDailyNutritionTargets({
    ...baseProfile,
    workoutCategories: ['stamina_building'],
    primaryGoal: 'stamina_building',
  });

  assert.ok(loss.calorieTarget < stamina.calorieTarget);
  assert.ok(muscle.calorieTarget > loss.calorieTarget);
  assert.ok(muscle.proteinTargetG >= stamina.proteinTargetG);
  assert.ok(stamina.carbTargetG > loss.carbTargetG);
});

test('Nutrition reference dish search and analysis builder work cleanly for dish refinement', () => {
  const indianMatches = searchNutritionReference('masala dosa', 5);
  assert.ok(indianMatches.some((item) => item.id === 'masala_dosa'));

  const analysis = buildAnalysisFromReferenceItem(indianMatches[0], { weightGrams: 200 });
  assert.strictEqual(analysis.sourceType, 'nutrition_db_ai');
  assert.strictEqual(analysis.estimatedWeightGrams, 200);
  assert.ok((analysis.perServing?.calories ?? 0) > 0);
});
