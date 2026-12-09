import type {
  ActivityLevel,
  DailyTargets,
  DietType,
  Goal,
  MicronutrientEstimate,
  UserProfile,
} from '@ai-food/shared-types';
import { MICRONUTRIENT_IDS } from '@ai-food/shared-types';
import type { NutritionProfilePayload } from '@/features/auth';
import { calculateTargets } from './calculateTargets';
import { createDefaultProfile } from './defaultProfile';

const GENDERS = new Set<UserProfile['gender']>(['male', 'female']);
const ACTIVITIES = new Set<ActivityLevel>(['low', 'medium', 'high']);
const GOALS = new Set<Goal>(['lose', 'maintain', 'gain']);
const DIET_TYPES = new Set<DietType>([
  'none',
  'halal',
  'vegan',
  'vegetarian',
]);
const MICRONUTRIENT_ID_SET = new Set<string>(MICRONUTRIENT_IDS);

function posNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function nonNegNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

function normalizeMicronutrients(
  raw: MicronutrientEstimate[] | null | undefined,
): MicronutrientEstimate[] | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (!Array.isArray(raw)) return null;
  const out: MicronutrientEstimate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.id !== 'string' || !MICRONUTRIENT_ID_SET.has(item.id)) {
      continue;
    }
    if (typeof item.amount !== 'number' || !Number.isFinite(item.amount)) {
      continue;
    }
    if (item.unit !== 'mg' && item.unit !== 'µg') continue;
    out.push({ id: item.id, amount: item.amount, unit: item.unit });
  }
  return out;
}

export function normalizeProfileForSync(
  rawProfile: Partial<UserProfile>,
  rawTargets: Partial<DailyTargets>,
  rawMicronutrientTargets?: MicronutrientEstimate[] | null,
): NutritionProfilePayload {
  const defaults = createDefaultProfile();
  const weight = posNum(rawProfile.weight, defaults.weight);
  const goal = GOALS.has(rawProfile.goal as Goal)
    ? (rawProfile.goal as Goal)
    : defaults.goal;

  const targetWeightFallback =
    goal === 'lose'
      ? Math.max(20, Math.round((weight - 5) * 10) / 10)
      : goal === 'gain'
        ? Math.min(300, Math.round((weight + 5) * 10) / 10)
        : weight;

  const targetWeightDate =
    typeof rawProfile.targetWeightDate === 'string' &&
    rawProfile.targetWeightDate.trim().length > 0
      ? rawProfile.targetWeightDate.trim()
      : defaults.targetWeightDate;

  const profile: UserProfile = {
    gender: GENDERS.has(rawProfile.gender as UserProfile['gender'])
      ? (rawProfile.gender as UserProfile['gender'])
      : defaults.gender,
    age: posNum(rawProfile.age, defaults.age),
    height: posNum(rawProfile.height, defaults.height),
    weight,
    targetWeight: posNum(rawProfile.targetWeight, targetWeightFallback),
    targetWeightDate,
    activity: ACTIVITIES.has(rawProfile.activity as ActivityLevel)
      ? (rawProfile.activity as ActivityLevel)
      : defaults.activity,
    goal,
    dietType: DIET_TYPES.has(rawProfile.dietType as DietType)
      ? (rawProfile.dietType as DietType)
      : defaults.dietType,
  };

  if (
    typeof rawProfile.planStartDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawProfile.planStartDate)
  ) {
    profile.planStartDate = rawProfile.planStartDate;
  }
  if (
    typeof rawProfile.planStartWeight === 'number' &&
    Number.isFinite(rawProfile.planStartWeight) &&
    rawProfile.planStartWeight > 0
  ) {
    profile.planStartWeight = rawProfile.planStartWeight;
  }

  const computedTargets = calculateTargets(profile).targets;
  const targets: DailyTargets = {
    kcal: posNum(rawTargets.kcal, computedTargets.kcal),
    protein: nonNegNum(rawTargets.protein, computedTargets.protein),
    fat: nonNegNum(rawTargets.fat, computedTargets.fat),
    carbs: nonNegNum(rawTargets.carbs, computedTargets.carbs),
    fiber: nonNegNum(rawTargets.fiber, computedTargets.fiber),
  };

  const micronutrientTargets = normalizeMicronutrients(rawMicronutrientTargets);
  return micronutrientTargets !== undefined
    ? { profile, targets, micronutrientTargets }
    : { profile, targets };
}
