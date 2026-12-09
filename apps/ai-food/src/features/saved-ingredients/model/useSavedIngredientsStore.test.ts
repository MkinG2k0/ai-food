import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoodItem } from '@ai-food/shared-types';
import {
  MAX_SAVED_INGREDIENTS,
  useSavedIngredientsStore,
} from './useSavedIngredientsStore';
import { savedIngredientToFoodItem } from './savedIngredient';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

const sampleItem: FoodItem = {
  id: 'i-1',
  name: 'Куриная грудка',
  calories: 330,
  protein: 62,
  carbs: 0,
  fat: 7,
  fiber: 0,
  grams: 200,
};

describe('useSavedIngredientsStore', () => {
  beforeEach(async () => {
    await act(async () => {
      await useSavedIngredientsStore.persist.rehydrate();
    });
    useSavedIngredientsStore.setState({ ingredients: [] });
  });

  it('saves item normalized to per100g and restores back to FoodItem', () => {
    const res = useSavedIngredientsStore
      .getState()
      .saveIngredientFromItem(sampleItem);
    expect(res).toBe('added');

    const saved = useSavedIngredientsStore.getState().ingredients[0];
    expect(saved?.defaultGrams).toBe(200);
    expect(saved?.per100g.calories).toBe(165);
    expect(saved?.per100g.protein).toBe(31);

    const restored = savedIngredientToFoodItem(saved!);
    expect(restored.name).toBe('Куриная грудка');
    expect(restored.grams).toBe(200);
    expect(restored.calories).toBe(330);
    expect(restored.protein).toBe(62);
  });

  it('deduplicates by case-insensitive trimmed name and toggles removal', () => {
    const first = useSavedIngredientsStore
      .getState()
      .saveIngredientFromItem(sampleItem);
    const second = useSavedIngredientsStore
      .getState()
      .saveIngredientFromItem({ ...sampleItem, name: '  куриная грудка ', calories: 340 });

    expect(first).toBe('added');
    expect(second).toBe('updated');
    expect(useSavedIngredientsStore.getState().ingredients).toHaveLength(1);
    expect(useSavedIngredientsStore.getState().isItemSaved('КУРИНАЯ ГРУДКА')).toBe(
      true,
    );

    const toggleOff = useSavedIngredientsStore
      .getState()
      .toggleSaveItem(sampleItem);
    expect(toggleOff).toBe('removed');
    expect(useSavedIngredientsStore.getState().ingredients).toHaveLength(0);
  });

  it('enforces MAX_SAVED_INGREDIENTS limit', () => {
    for (let i = 0; i < MAX_SAVED_INGREDIENTS; i += 1) {
      useSavedIngredientsStore.getState().saveIngredientFromItem({
        ...sampleItem,
        id: `i-${i}`,
        name: `Продукт ${i}`,
      });
    }
    const over = useSavedIngredientsStore
      .getState()
      .saveIngredientFromItem({ ...sampleItem, id: 'over', name: 'Лишний' });
    expect(over).toBe('limit');
    expect(useSavedIngredientsStore.getState().ingredients).toHaveLength(
      MAX_SAVED_INGREDIENTS,
    );
  });
});
