import {
  FOOD_TYPES,
  type FoodItem,
  type FoodType,
  type Meal,
  type MicronutrientEstimate,
} from '@ai-food/shared-types';
import { sumItemCalories, sumItemGrams, useDiaryStore } from '@/entities/meal';
import { queueDiarySync } from '@/features/diary-sync';
import {
  fetchFriendMealPhotoBlobApi,
  saveMealImage,
  timestampForSelectedDate,
} from '@/shared/lib';
import type { FriendProfileMeal } from '../api/friendsApi';

const FOOD_TYPE_SET = new Set<string>(FOOD_TYPES);

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `copy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeFoodType(raw: string | undefined): FoodType | undefined {
  return raw && FOOD_TYPE_SET.has(raw) ? (raw as FoodType) : undefined;
}

export function normalizeMicronutrients(
  raw: unknown,
): MicronutrientEstimate[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: MicronutrientEstimate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string') continue;
    if (typeof r.amount !== 'number' || !Number.isFinite(r.amount)) continue;
    if (r.unit !== 'mg' && r.unit !== 'µg') continue;
    out.push({
      id: r.id as MicronutrientEstimate['id'],
      amount: r.amount,
      unit: r.unit,
    });
  }
  return out.length > 0 ? out : undefined;
}

export function buildCopiedMealFromFriend(
  meal: FriendProfileMeal,
  options?: { imageUris?: string[]; timestamp?: string },
): Meal {
  const dishName = meal.name?.trim() || 'Приём пищи';
  const items: FoodItem[] =
    meal.items && meal.items.length > 0
      ? meal.items.map((item) => ({
          id: newId(),
          name: item.name?.trim() || dishName,
          calories: item.calories,
          protein: item.protein,
          carbs: item.carbs,
          fat: item.fat,
          fiber: item.fiber ?? 0,
          grams: item.grams > 0 ? item.grams : 100,
        }))
      : [
          {
            id: newId(),
            name: dishName,
            calories: meal.totalCalories,
            protein: meal.protein,
            carbs: meal.carbs,
            fat: meal.fat,
            fiber: 0,
            grams: meal.totalGrams && meal.totalGrams > 0 ? meal.totalGrams : 100,
          },
        ];

  const totalCalories =
    meal.items && meal.items.length > 0
      ? sumItemCalories(items)
      : meal.totalCalories;
  const totalGrams =
    meal.totalGrams && meal.totalGrams > 0
      ? meal.totalGrams
      : sumItemGrams(items);
  const foodType = normalizeFoodType(meal.foodType);
  const micronutrients = normalizeMicronutrients(meal.micronutrients);
  const imageUris =
    options?.imageUris && options.imageUris.length > 0
      ? options.imageUris
      : undefined;

  return {
    id: newId(),
    timestamp: options?.timestamp ?? new Date().toISOString(),
    name: dishName,
    status: 'ready',
    items,
    totalCalories,
    ...(meal.portions && meal.portions > 0 ? { portions: meal.portions } : {}),
    ...(totalGrams > 0 ? { totalGrams } : {}),
    ...(foodType ? { foodType } : {}),
    ...(micronutrients ? { micronutrients } : {}),
    ...(imageUris ? { imageUri: imageUris[0], imageUris } : {}),
  };
}

async function copyFriendPhotos(
  friendUserId: string | undefined,
  photoIds: string[] | undefined,
): Promise<string[]> {
  if (!friendUserId || !photoIds || photoIds.length === 0) return [];
  const saved: string[] = [];
  for (const photoId of photoIds) {
    try {
      const blob = await fetchFriendMealPhotoBlobApi(friendUserId, photoId);
      if (!blob || blob.size === 0) continue;
      const ext = blob.type.includes('png') ? 'png' : 'jpg';
      const file = new File([blob], `friend-${photoId}.${ext}`, {
        type: blob.type || 'image/jpeg',
      });
      const uri = await saveMealImage(file);
      saved.push(uri);
    } catch {
      // Graceful fallback — meal copy still succeeds without photos
    }
  }
  return saved;
}

export async function copyFriendMealToDiary(
  meal: FriendProfileMeal,
  friendUserId?: string,
): Promise<Meal> {
  const imageUris = await copyFriendPhotos(friendUserId, meal.photoIds);
  const { selectedDate, addMeal } = useDiaryStore.getState();
  const copied = buildCopiedMealFromFriend(meal, {
    imageUris,
    timestamp: timestampForSelectedDate(selectedDate),
  });
  addMeal(copied);
  queueDiarySync({ mode: 'upsert', mealIds: [copied.id] });
  return copied;
}
