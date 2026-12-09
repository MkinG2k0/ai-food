import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { FoodItem } from '@ai-food/shared-types';
import { capacitorStorage } from '@/shared/lib';
import {
  foodItemToSavedIngredient,
  normalizeIngredientKey,
  type SavedIngredient,
} from './savedIngredient';

export const MAX_SAVED_INGREDIENTS = 100;

export type SaveIngredientResult = 'added' | 'updated' | 'limit';
export type ToggleSavedIngredientResult = 'added' | 'removed' | 'limit';

interface SavedIngredientsState {
  ingredients: SavedIngredient[];
  saveIngredientFromItem: (item: FoodItem) => SaveIngredientResult;
  removeIngredient: (id: string) => void;
  isItemSaved: (name: string) => boolean;
  toggleSaveItem: (item: FoodItem) => ToggleSavedIngredientResult;
}

export const useSavedIngredientsStore = create<SavedIngredientsState>()(
  persist(
    (set, get) => ({
      ingredients: [],
      saveIngredientFromItem: (item) => {
        const key = normalizeIngredientKey(item.name);
        if (!key) return 'limit';
        const next = foodItemToSavedIngredient(item);
        const current = get().ingredients;
        const existingIdx = current.findIndex(
          (ing) => normalizeIngredientKey(ing.name) === key,
        );
        if (existingIdx !== -1) {
          const updated = [...current];
          updated[existingIdx] = {
            ...next,
            id: current[existingIdx].id,
          };
          set({ ingredients: updated });
          return 'updated';
        }
        if (current.length >= MAX_SAVED_INGREDIENTS) return 'limit';
        set({ ingredients: [next, ...current] });
        return 'added';
      },
      removeIngredient: (id) =>
        set((state) => ({
          ingredients: state.ingredients.filter((ing) => ing.id !== id),
        })),
      isItemSaved: (name) => {
        const key = normalizeIngredientKey(name);
        if (!key) return false;
        return get().ingredients.some(
          (ing) => normalizeIngredientKey(ing.name) === key,
        );
      },
      toggleSaveItem: (item) => {
        const key = normalizeIngredientKey(item.name);
        if (!key) return 'limit';
        const existing = get().ingredients.find(
          (ing) => normalizeIngredientKey(ing.name) === key,
        );
        if (existing) {
          get().removeIngredient(existing.id);
          return 'removed';
        }
        const res = get().saveIngredientFromItem(item);
        return res === 'limit' ? 'limit' : 'added';
      },
    }),
    {
      name: 'ai-food-saved-ingredients',
      storage: createJSONStorage(() => capacitorStorage),
      partialize: (state) => ({ ingredients: state.ingredients }),
    },
  ),
);
