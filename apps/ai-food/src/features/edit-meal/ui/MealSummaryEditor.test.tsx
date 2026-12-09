import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Meal } from '@ai-food/shared-types';
import { useDiaryStore } from '@/entities/meal';
import { MealSummaryEditor } from './MealSummaryEditor';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

const mealBase: Meal = {
  id: 'm1',
  timestamp: '2026-06-24T12:00:00.000Z',
  name: 'Burger',
  portions: 1,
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

function MealSummaryHarness({ mealId }: { mealId: string }) {
  const meal = useDiaryStore((s) => s.meals.find((m) => m.id === mealId));
  if (!meal) return null;
  return <MealSummaryEditor meal={meal} />;
}

describe('MealSummaryEditor portions input', () => {
  beforeEach(async () => {
    await act(async () => {
      await useDiaryStore.persist.rehydrate();
    });
    useDiaryStore.setState({ meals: [{ ...mealBase }], selectedDate: new Date() });
  });

  it('typing portions and blurring scales KBJU like +/-', () => {
    render(<MealSummaryHarness mealId="m1" />);

    const kcal = screen.getByLabelText('Калории блюда') as HTMLInputElement;
    expect(kcal.value).toBe('500');

    const portions = screen.getByLabelText('Съеденные порции (меняет КБЖУ)');
    fireEvent.focus(portions);
    fireEvent.change(portions, { target: { value: '0.5' } });
    fireEvent.blur(portions);

    expect((screen.getByLabelText('Калории блюда') as HTMLInputElement).value).toBe(
      '250',
    );
    expect(useDiaryStore.getState().meals[0]?.portions).toBe(0.5);
    expect(useDiaryStore.getState().meals[0]?.totalCalories).toBe(250);
  });

  it('dish weight change scales composition KBJU totals', () => {
    render(<MealSummaryHarness mealId="m1" />);

    const grams = screen.getByLabelText(
      'Граммовка всего блюда (масштабирует граммы и КБЖУ состава)',
    );
    fireEvent.focus(grams);
    fireEvent.change(grams, { target: { value: '400' } });
    fireEvent.blur(grams);

    expect(
      (screen.getByLabelText('Калории блюда') as HTMLInputElement).value,
    ).toBe('1000');
    expect(
      (screen.getByLabelText('Белки блюда') as HTMLInputElement).value,
    ).toBe('60');
    const meal = useDiaryStore.getState().meals[0];
    expect(meal?.totalGrams).toBe(400);
    expect(meal?.totalCalories).toBe(1000);
    expect(meal?.items[0]?.calories).toBe(400);
    expect(meal?.items[1]?.calories).toBe(600);
    expect(meal?.items[0]?.grams).toBe(160);
    expect(meal?.items[1]?.grams).toBe(240);
    expect(meal?.portions).toBe(1);
  });

  it('edits dish name inline and updates store', () => {
    render(<MealSummaryHarness mealId="m1" />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Редактировать название' }),
    );
    const input = screen.getByLabelText('Название блюда') as HTMLInputElement;
    expect(input.value).toBe('Burger');

    fireEvent.change(input, { target: { value: '  Чикен бургер  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(
      screen.getByRole('heading', { name: 'Чикен бургер' }),
    ).toBeInTheDocument();
    expect(useDiaryStore.getState().meals[0]?.name).toBe('Чикен бургер');
  });

  it('cancels name edit on Escape without modifying meal', () => {
    render(<MealSummaryHarness mealId="m1" />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Редактировать название' }),
    );
    const input = screen.getByLabelText('Название блюда');
    fireEvent.change(input, { target: { value: 'Другое' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.getByRole('heading', { name: 'Burger' })).toBeInTheDocument();
    expect(useDiaryStore.getState().meals[0]?.name).toBe('Burger');
  });

  it('recalculates calories when editing macros and scales macros when editing calories', () => {
    render(<MealSummaryHarness mealId="m1" />);

    const kcal = screen.getByLabelText('Калории блюда');
    fireEvent.focus(kcal);
    fireEvent.change(kcal, { target: { value: '1000' } });
    fireEvent.blur(kcal);

    expect(
      (screen.getByLabelText('Белки блюда') as HTMLInputElement).value,
    ).toBe('60');
    expect(
      (screen.getByLabelText('Углеводы блюда') as HTMLInputElement).value,
    ).toBe('80');
    expect(
      (screen.getByLabelText('Жиры блюда') as HTMLInputElement).value,
    ).toBe('44');

    const protein = screen.getByLabelText('Белки блюда');
    fireEvent.focus(protein);
    fireEvent.change(protein, { target: { value: '30' } });
    fireEvent.blur(protein);

    // 30*4 + 80*4 + 44*9 = 120 + 320 + 396 = 836
    expect(
      (screen.getByLabelText('Калории блюда') as HTMLInputElement).value,
    ).toBe('836');
    expect(useDiaryStore.getState().meals[0]?.totalCalories).toBe(836);
  });
});