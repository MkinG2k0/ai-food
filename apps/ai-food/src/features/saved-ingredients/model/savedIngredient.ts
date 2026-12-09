import type { FoodItem } from '@ai-food/shared-types';
import {
  nutrientsFromPer100,
  nutrientsPer100FromPortion,
  resolveItemGrams,
  sanitizeGrams,
  type PortionNutrients,
} from '@/entities/meal';

export interface SavedIngredient {
  id: string;
  name: string;
  per100g: PortionNutrients;
  defaultGrams: number;
  createdAt: string;
}

export function normalizeIngredientKey(name: string): string {
  return name.trim().toLowerCase();
}

export function foodItemToSavedIngredient(item: FoodItem): SavedIngredient {
  const grams = resolveItemGrams(item);
  const effectiveGrams = grams > 0 ? grams : 100;
  const per100g = nutrientsPer100FromPortion({
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    fiber: item.fiber ?? 0,
    grams: effectiveGrams,
  });
  return {
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `ing-${Date.now()}`,
    name: item.name.trim() || 'Ингредиент',
    per100g,
    defaultGrams: sanitizeGrams(effectiveGrams),
    createdAt: new Date().toISOString(),
  };
}

export function savedIngredientToFoodItem(
  saved: SavedIngredient,
  grams?: number,
): Omit<FoodItem, 'id'> {
  const targetGrams = sanitizeGrams(grams ?? saved.defaultGrams);
  const macros = nutrientsFromPer100(saved.per100g, targetGrams);
  return {
    name: saved.name,
    grams: targetGrams,
    ...macros,
  };
}
