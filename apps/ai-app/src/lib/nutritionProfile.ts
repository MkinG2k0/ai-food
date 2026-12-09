import { z } from 'zod';

const profileSchema = z.object({
  gender: z.enum(['male', 'female']),
  age: z.number().positive(),
  height: z.number().positive(),
  weight: z.number().positive(),
  targetWeight: z.number().positive(),
  targetWeightDate: z.string().min(1),
  activity: z.enum(['low', 'medium', 'high']),
  goal: z.enum(['lose', 'maintain', 'gain']),
  dietType: z.enum(['none', 'halal', 'vegan', 'vegetarian']),
  planStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  planStartWeight: z.number().positive().nullish(),
});

const targetsSchema = z.object({
  kcal: z.number().positive(),
  protein: z.number().nonnegative(),
  fat: z.number().nonnegative(),
  carbs: z.number().nonnegative(),
  fiber: z.number().nonnegative(),
});

const micronutrientIdSchema = z.enum([
  'vitaminA',
  'vitaminC',
  'vitaminD',
  'vitaminE',
  'vitaminK',
  'vitaminB1',
  'vitaminB2',
  'vitaminB3',
  'vitaminB5',
  'vitaminB6',
  'vitaminB7',
  'folate',
  'vitaminB12',
  'calcium',
  'magnesium',
  'zinc',
  'iron',
  'copper',
  'manganese',
  'iodine',
  'selenium',
  'chromium',
  'molybdenum',
  'potassium',
  'phosphorus',
]);

const micronutrientTargetSchema = z.object({
  id: micronutrientIdSchema,
  amount: z.number(),
  unit: z.enum(['mg', 'µg']),
});

export const nutritionProfileBodySchema = z.object({
  profile: profileSchema,
  targets: targetsSchema,
  micronutrientTargets: z
    .array(micronutrientTargetSchema)
    .nullable()
    .optional(),
});

export type NutritionProfilePayload = z.infer<typeof nutritionProfileBodySchema>;

function stripNullishPlanStart(
  payload: NutritionProfilePayload,
): NutritionProfilePayload {
  const { planStartDate, planStartWeight, ...restProfile } = payload.profile;
  const profile = {
    ...restProfile,
    ...(planStartDate != null ? { planStartDate } : {}),
    ...(planStartWeight != null ? { planStartWeight } : {}),
  };
  const base = { ...payload, profile };
  if (base.micronutrientTargets === undefined) {
    const { micronutrientTargets: _omit, ...rest } = base;
    return rest;
  }
  return base;
}

export function parseNutritionProfile(
  value: unknown,
): NutritionProfilePayload | null {
  const parsed = nutritionProfileBodySchema.safeParse(value);
  if (!parsed.success) return null;
  return stripNullishPlanStart(parsed.data);
}

export function serializeNutritionProfile(
  payload: NutritionProfilePayload,
): NutritionProfilePayload {
  return stripNullishPlanStart(nutritionProfileBodySchema.parse(payload));
}
