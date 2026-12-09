import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

import {
  recoverStaleAnalyzingMeals,
  useDiaryStore,
} from './useDiaryStore';
import {
  beginMealAnalyze,
  endMealAnalyze,
  resetMealAnalyzeInFlight,
} from './analyzeInFlight';
import { isSameDay } from '@/shared/lib';
import type { Meal } from '@ai-food/shared-types';

const mockMeal: Meal = {
  id: '1',
  timestamp: '2026-06-24T10:00:00.000Z',
  items: [
    {
      id: 'item-1',
      name: 'Chicken Salad',
      calories: 320,
      protein: 35,
      carbs: 18,
      fat: 12,
      fiber: 5,
      grams: 100,
    },
  ],
  totalCalories: 320,
};

describe('useDiaryStore', () => {
  beforeEach(async () => {
    resetMealAnalyzeInFlight();
    await act(async () => {
      await useDiaryStore.persist.rehydrate();
    });
    useDiaryStore.setState({ meals: [], selectedDate: new Date() });
  });

  it('recoverStaleAnalyzingMeals flips analyzing to error', () => {
    useDiaryStore.setState({
      meals: [
        { ...mockMeal, id: 'a', status: 'analyzing' },
        { ...mockMeal, id: 'b', status: 'ready' },
        { ...mockMeal, id: 'c', status: 'error' },
      ],
    });
    expect(recoverStaleAnalyzingMeals()).toBe(1);
    const meals = useDiaryStore.getState().meals;
    expect(meals.find((m) => m.id === 'a')?.status).toBe('error');
    expect(meals.find((m) => m.id === 'b')?.status).toBe('ready');
    expect(meals.find((m) => m.id === 'c')?.status).toBe('error');
  });

  it('recoverStaleAnalyzingMeals skips in-flight analyzes', () => {
    useDiaryStore.setState({
      meals: [{ ...mockMeal, id: 'live', status: 'analyzing' }],
    });
    beginMealAnalyze('live');
    expect(recoverStaleAnalyzingMeals()).toBe(0);
    expect(useDiaryStore.getState().meals[0]?.status).toBe('analyzing');
    endMealAnalyze('live');
  });

  it('recoverStaleAnalyzingMeals keeps analyzing when a gateway job id is present', () => {
    useDiaryStore.setState({
      meals: [
        { ...mockMeal, id: 'jobbed', status: 'analyzing', analyzeJobId: 'job-1' },
      ],
    });
    expect(recoverStaleAnalyzingMeals()).toBe(0);
    expect(useDiaryStore.getState().meals[0]?.status).toBe('analyzing');
    expect(useDiaryStore.getState().meals[0]?.analyzeJobId).toBe('job-1');
  });

  it('starts with empty meals', () => {
    const { result } = renderHook(() => useDiaryStore());
    expect(result.current.meals).toHaveLength(0);
  });

  it('exposes selectedDate defaulting to today', () => {
    const { result } = renderHook(() => useDiaryStore());
    expect(result.current.selectedDate).toBeInstanceOf(Date);
    expect(isSameDay(result.current.selectedDate, new Date())).toBe(true);
  });

  it('updates selectedDate via setSelectedDate', async () => {
    const { result } = renderHook(() => useDiaryStore());
    const past = new Date();
    past.setDate(past.getDate() - 3);
    await act(async () => {
      result.current.setSelectedDate(past);
    });
    expect(isSameDay(result.current.selectedDate, past)).toBe(true);
  });

  it('clearDiary does not wipe selectedDate', async () => {
    const { result } = renderHook(() => useDiaryStore());
    const past = new Date();
    past.setDate(past.getDate() - 2);
    await act(async () => {
      result.current.setSelectedDate(past);
      result.current.addMeal(mockMeal);
      result.current.clearDiary();
    });
    expect(result.current.meals).toHaveLength(0);
    expect(isSameDay(result.current.selectedDate, past)).toBe(true);
  });

  it('adds a meal', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(mockMeal);
    });
    expect(result.current.meals).toHaveLength(1);
    expect(result.current.meals[0]).toMatchObject(mockMeal);
    expect(result.current.meals[0].clientUpdatedAt).toBeTruthy();
  });

  it('prepends newer meals (newest first)', async () => {
    const { result } = renderHook(() => useDiaryStore());
    const meal2: Meal = { ...mockMeal, id: '2', timestamp: '2026-06-24T11:00:00.000Z' };
    await act(async () => {
      result.current.addMeal(mockMeal);
      result.current.addMeal(meal2);
    });
    expect(result.current.meals[0].id).toBe('2');
    expect(result.current.meals[1].id).toBe('1');
  });

  it('clears all meals', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(mockMeal);
      result.current.clearDiary();
    });
    expect(result.current.meals).toHaveLength(0);
  });

  it('updates a meal by id', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(mockMeal);
      result.current.updateMeal('1', {
        status: 'ready',
        totalCalories: 400,
      });
    });
    expect(result.current.meals[0].totalCalories).toBe(400);
    expect(result.current.meals[0].status).toBe('ready');
  });

  it('removes a meal by id', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(mockMeal);
      result.current.removeMeal('1');
    });
    expect(result.current.meals).toHaveLength(0);
  });

  const multiItemMeal: Meal = {
    id: 'm1',
    timestamp: '2026-06-24T12:00:00.000Z',
    name: 'Burger',
    items: [
      {
        id: 'a',
        name: 'Bun',
        calories: 200,
        protein: 6,
        carbs: 40,
        fat: 2,
        fiber: 2,
        grams: 80,
      },
      {
        id: 'b',
        name: 'Patty',
        calories: 300,
        protein: 24,
        carbs: 0,
        fat: 20,
        fiber: 0,
        grams: 120,
      },
    ],
    totalCalories: 500,
  };

  it('updateMealItem patches item and recalculates totalCalories', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.updateMealItem('m1', 'a', { calories: 250, protein: 8 });
    });
    const meal = result.current.meals[0];
    expect(meal.items[0].calories).toBe(250);
    expect(meal.items[0].protein).toBe(8);
    expect(meal.items[0].name).toBe('Bun');
    expect(meal.totalCalories).toBe(550);
  });

  it('updateMealItem is no-op for unknown meal or item', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.updateMealItem('missing', 'a', { calories: 1 });
      result.current.updateMealItem('m1', 'missing', { calories: 1 });
    });
    expect(result.current.meals[0]).toMatchObject(multiItemMeal);
  });

  it('updateMealItem clamps negative and NaN nutrient values to >= 0 finite', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.updateMealItem('m1', 'a', {
        calories: -10,
        protein: Number.NaN,
        carbs: Infinity,
        fat: -5,
      });
    });
    const item = result.current.meals[0].items[0];
    expect(item.calories).toBe(0);
    expect(item.protein).toBe(0);
    expect(item.carbs).toBe(0);
    expect(item.fat).toBe(0);
    expect(result.current.meals[0].totalCalories).toBe(300);
  });

  it('removeMealItem removes item and recalculates totalCalories', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.removeMealItem('m1', 'a');
    });
    const meal = result.current.meals[0];
    expect(meal.items).toHaveLength(1);
    expect(meal.items[0].id).toBe('b');
    expect(meal.totalCalories).toBe(300);
  });

  it('removeMealItem leaving empty items keeps meal with totalCalories 0', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.removeMealItem('m1', 'a');
      result.current.removeMealItem('m1', 'b');
    });
    const meal = result.current.meals[0];
    expect(meal).toBeDefined();
    expect(meal.id).toBe('m1');
    expect(meal.items).toEqual([]);
    expect(meal.totalCalories).toBe(0);
  });

  it('updateMealNutrition scales all items so sum matches target', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.updateMealNutrition('m1', { calories: 1000, protein: 60 });
    });
    const meal = result.current.meals[0];
    const sumCal = meal.items.reduce((s, i) => s + i.calories, 0);
    const sumPro = meal.items.reduce((s, i) => s + i.protein, 0);
    // Integer rounding may drift sum by ±items.length
    expect(sumCal).toBeGreaterThanOrEqual(1000 - meal.items.length);
    expect(sumCal).toBeLessThanOrEqual(1000 + meal.items.length);
    expect(sumPro).toBeGreaterThanOrEqual(60 - meal.items.length);
    expect(sumPro).toBeLessThanOrEqual(60 + meal.items.length);
    expect(meal.totalCalories).toBe(sumCal);
    expect(
      meal.items.every(
        (i) =>
          Number.isInteger(i.calories) &&
          Number.isInteger(i.protein) &&
          Number.isInteger(i.carbs) &&
          Number.isInteger(i.fat),
      ),
    ).toBe(true);
    // carbs/fat unchanged when not passed
    expect(meal.items.reduce((s, i) => s + i.carbs, 0)).toBe(40);
    expect(meal.items.reduce((s, i) => s + i.fat, 0)).toBe(22);
  });

  it('updateMealNutrition puts target on first item when current sum is 0', async () => {
    const zeroMeal: Meal = {
      ...multiItemMeal,
      id: 'z1',
      items: [
        { id: 'a', name: 'A', calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, grams: 100 },
        { id: 'b', name: 'B', calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, grams: 100 },
      ],
      totalCalories: 0,
    };
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(zeroMeal);
      result.current.updateMealNutrition('z1', { calories: 400, protein: 20 });
    });
    const meal = result.current.meals[0];
    expect(meal.items[0].calories).toBe(400);
    expect(meal.items[0].protein).toBe(20);
    expect(meal.items[1].calories).toBe(0);
    expect(meal.items[1].protein).toBe(0);
    expect(meal.totalCalories).toBe(400);
  });

  it('updateMealNutrition is no-op when items are empty', async () => {
    const emptyMeal: Meal = {
      id: 'e1',
      timestamp: '2026-06-24T12:00:00.000Z',
      items: [],
      totalCalories: 0,
      name: 'Empty',
    };
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(emptyMeal);
      result.current.updateMealNutrition('e1', { calories: 500, protein: 30 });
    });
    expect(result.current.meals[0]).toMatchObject(emptyMeal);
  });

  it('setMealPortions scales items, grams and totalCalories by 0.25 steps', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, portions: 1 });
      result.current.setMealPortions('m1', 1.5);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(1.5);
    expect(meal.items[0].calories).toBe(300);
    expect(meal.items[0].grams).toBe(120);
    expect(meal.items[1].calories).toBe(450);
    expect(meal.totalCalories).toBe(750);
  });

  it('setMealPortions treats missing portions as 1 and clamps to min 0.25', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal(multiItemMeal);
      result.current.setMealPortions('m1', 0.25);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(0.25);
    expect(meal.items[0].calories).toBe(50);
    expect(meal.items[1].calories).toBe(75);
    expect(meal.totalCalories).toBe(125);
  });

  it('setMealPortions is no-op when portions unchanged after normalize', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, portions: 1 });
      result.current.setMealPortions('m1', 1.1);
    });
    expect(result.current.meals[0].portions).toBe(1);
    expect(result.current.meals[0].totalCalories).toBe(500);
  });

  it('redefineMealPortions updates count without scaling KBJU', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, portions: 1 });
      result.current.redefineMealPortions('m1', 2);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(2);
    expect(meal.items[0].calories).toBe(200);
    expect(meal.items[1].calories).toBe(300);
    expect(meal.totalCalories).toBe(500);
  });

  it('redefineMealPortions then setMealPortions scales from new baseline', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, portions: 1 });
      result.current.redefineMealPortions('m1', 2);
      result.current.setMealPortions('m1', 1);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(1);
    expect(meal.totalCalories).toBe(250);
  });

  it('setMealTotalGrams redistributes grams and scales KBJU by weight', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({
        ...multiItemMeal,
        totalGrams: 200,
        items: [
          { ...multiItemMeal.items[0], grams: 80 },
          { ...multiItemMeal.items[1], grams: 120 },
        ],
      });
      result.current.setMealTotalGrams('m1', 400);
    });
    const meal = result.current.meals[0];
    expect(meal.totalGrams).toBe(400);
    expect(meal.items[0].grams).toBe(160);
    expect(meal.items[1].grams).toBe(240);
    expect(meal.items[0].calories).toBe(400);
    expect(meal.items[1].calories).toBe(600);
    expect(meal.totalCalories).toBe(1000);
    expect(meal.items[0].protein).toBe(12);
    expect(meal.items[1].protein).toBe(48);
  });

  it('setMealTotalGrams keeps portions unchanged while scaling composition', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({
        ...multiItemMeal,
        portions: 2,
        totalGrams: 200,
        items: [
          { ...multiItemMeal.items[0], grams: 80 },
          { ...multiItemMeal.items[1], grams: 120 },
        ],
      });
      result.current.setMealTotalGrams('m1', 100);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(2);
    expect(meal.totalGrams).toBe(100);
    expect(meal.totalCalories).toBe(250);
    expect(meal.items[0].grams).toBe(40);
    expect(meal.items[1].grams).toBe(60);
    expect(meal.items[0].calories).toBe(100);
    expect(meal.items[1].calories).toBe(150);
  });

  it('setMealTotalGrams round-trips grams and KBJU', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({
        ...multiItemMeal,
        totalGrams: 200,
        items: [
          { ...multiItemMeal.items[0], grams: 80 },
          { ...multiItemMeal.items[1], grams: 120 },
        ],
      });
      result.current.setMealTotalGrams('m1', 400);
      result.current.setMealTotalGrams('m1', 200);
    });
    const meal = result.current.meals[0];
    expect(meal.totalGrams).toBe(200);
    expect(meal.items[0].grams).toBe(80);
    expect(meal.items[1].grams).toBe(120);
    expect(meal.totalCalories).toBe(500);
    expect(meal.items[0].calories).toBe(200);
    expect(meal.items[1].calories).toBe(300);
  });

  it('updateMealItem grams scales item KBJU and later dish scale uses new share', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({
        ...multiItemMeal,
        totalGrams: 200,
        items: [
          { ...multiItemMeal.items[0], id: 'chicken', grams: 80 },
          { ...multiItemMeal.items[1], id: 'veg', grams: 120 },
        ],
      });
      result.current.updateMealItem('m1', 'chicken', { grams: 160 });
    });
    expect(result.current.meals[0].totalGrams).toBe(280);
    expect(result.current.meals[0].items[0].grams).toBe(160);
    expect(result.current.meals[0].items[0].calories).toBe(400);
    expect(result.current.meals[0].totalCalories).toBe(700);

    await act(async () => {
      result.current.setMealTotalGrams('m1', 140);
    });
    const meal = result.current.meals[0];
    expect(meal.totalGrams).toBe(140);
    expect(meal.items[0].grams).toBe(80);
    expect(meal.items[1].grams).toBe(60);
    expect(meal.items[0].calories).toBe(200);
    expect(meal.items[1].calories).toBe(150);
    expect(meal.totalCalories).toBe(350);
  });

  it('updateMealItem grams-only scales nutrients by weight ratio', async () => {
    const { result } = renderHook(() => useDiaryStore());
    const tinyItemMeal: Meal = {
      id: 'tiny',
      timestamp: '2026-06-24T12:00:00.000Z',
      name: 'Spice',
      items: [
        {
          id: 'spice',
          name: 'Salt',
          calories: 200,
          protein: 10,
          carbs: 20,
          fat: 5,
          fiber: 0,
          grams: 100,
        },
      ],
      totalCalories: 200,
      totalGrams: 100,
    };
    await act(async () => {
      result.current.addMeal(tinyItemMeal);
      result.current.updateMealItem('tiny', 'spice', { grams: 50 });
    });
    const item = result.current.meals[0].items[0];
    expect(item.grams).toBe(50);
    expect(item.calories).toBe(100);
    expect(item.protein).toBe(5);
    expect(result.current.meals[0].totalCalories).toBe(100);
    expect(result.current.meals[0].totalGrams).toBe(50);
  });

  it('setMealTotalGrams with single item scales KBJU with weight', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({
        id: 'g1',
        timestamp: '2026-06-24T12:00:00.000Z',
        name: 'Pinch',
        items: [
          {
            id: 'a',
            name: 'Spice',
            calories: 5,
            protein: 1,
            carbs: 0,
            fat: 0,
            fiber: 0,
            grams: 1,
          },
        ],
        totalCalories: 5,
        totalGrams: 1,
      });
      result.current.setMealTotalGrams('g1', 2);
    });
    const meal = result.current.meals[0];
    expect(meal.totalGrams).toBe(2);
    expect(meal.items[0].grams).toBe(2);
    expect(meal.totalCalories).toBe(10);
    expect(meal.items[0].calories).toBe(10);
    expect(meal.items[0].protein).toBe(2);
  });

  it('redefineMealPortions after setMealPortions keeps baseline macros', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, portions: 1 });
      result.current.setMealPortions('m1', 2);
      result.current.redefineMealPortions('m1', 2);
    });
    const meal = result.current.meals[0];
    expect(meal.portions).toBe(2);
    expect(meal.totalCalories).toBe(1000);
    expect(meal.items[0].calories).toBe(400);
  });

  it('addMealItem appends item and updates totalCalories and totalGrams', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, totalGrams: 200 });
      result.current.addMealItem('m1', {
        name: 'Cheese',
        calories: 120,
        protein: 8,
        carbs: 1,
        fat: 9,
        fiber: 0,
        grams: 30,
      });
    });
    const meal = result.current.meals[0];
    expect(meal.items).toHaveLength(3);
    expect(meal.items[2].name).toBe('Cheese');
    expect(meal.items[2].id).toBeTruthy();
    expect(meal.totalCalories).toBe(620);
    expect(meal.totalGrams).toBe(230);
  });

  it('replaceMealItem replaces target item keeping its id and recalculates totals', async () => {
    const { result } = renderHook(() => useDiaryStore());
    await act(async () => {
      result.current.addMeal({ ...multiItemMeal, totalGrams: 200 });
      result.current.replaceMealItem('m1', 'a', {
        name: 'Wholegrain Bun',
        calories: 160,
        protein: 7,
        carbs: 30,
        fat: 2,
        fiber: 5,
        grams: 70,
      });
    });
    const meal = result.current.meals[0];
    expect(meal.items).toHaveLength(2);
    expect(meal.items[0]).toMatchObject({
      id: 'a',
      name: 'Wholegrain Bun',
      calories: 160,
      grams: 70,
    });
    expect(meal.totalCalories).toBe(460);
    expect(meal.totalGrams).toBe(190);
  });
});
