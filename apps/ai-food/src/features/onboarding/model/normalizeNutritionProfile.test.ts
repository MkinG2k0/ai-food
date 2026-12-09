import { describe, expect, it } from 'vitest';
import { normalizeProfileForSync } from './normalizeNutritionProfile';

describe('normalizeProfileForSync', () => {
  it('fills missing legacy fields like targetWeightDate, targetWeight, dietType', () => {
    const legacyProfile = {
      gender: 'female' as const,
      age: 30,
      height: 168,
      weight: 64,
      activity: 'medium' as const,
      goal: 'lose' as const,
    };
    const legacyTargets = {
      kcal: 1700,
      protein: 110,
      fat: 55,
      carbs: 190,
      fiber: 25,
    };

    const result = normalizeProfileForSync(legacyProfile, legacyTargets, null);

    expect(result.profile.dietType).toBe('none');
    expect(result.profile.targetWeight).toBe(59);
    expect(result.profile.targetWeightDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.targets).toEqual(legacyTargets);
    expect(result.micronutrientTargets).toBeNull();
  });

  it('strips invalid planStartDate and planStartWeight', () => {
    const result = normalizeProfileForSync(
      {
        gender: 'male',
        age: 28,
        height: 180,
        weight: 80,
        targetWeight: 75,
        targetWeightDate: '',
        activity: 'low',
        goal: 'lose',
        dietType: 'none',
        planStartDate: 'bad-date',
        planStartWeight: 0,
      },
      { kcal: 0, protein: -5, fat: 60, carbs: 200, fiber: 25 },
    );

    expect(result.profile.targetWeightDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.profile).not.toHaveProperty('planStartDate');
    expect(result.profile).not.toHaveProperty('planStartWeight');
    expect(result.targets.kcal).toBeGreaterThan(0);
    expect(result.targets.protein).toBeGreaterThanOrEqual(0);
  });
});
