import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSavedIngredientsStore } from '../model/useSavedIngredientsStore';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/shared/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/ui')>();
  return {
    ...actual,
    BottomSheet: ({
      open,
      children,
    }: {
      open: boolean;
      onClose: () => void;
      children: React.ReactNode;
    }) => (open ? <div data-testid="saved-picker-sheet">{children}</div> : null),
  };
});

import { SavedIngredientsPickerSheet } from './SavedIngredientsPickerSheet';

describe('SavedIngredientsPickerSheet', () => {
  beforeEach(() => {
    useSavedIngredientsStore.setState({
      ingredients: [
        {
          id: 'ing-1',
          name: 'Гречка отварная',
          defaultGrams: 150,
          per100g: { calories: 110, protein: 4, carbs: 21, fat: 1, fiber: 2 },
          createdAt: '2026-08-01T00:00:00.000Z',
        },
        {
          id: 'ing-2',
          name: 'Авокадо',
          defaultGrams: 50,
          per100g: { calories: 160, protein: 2, carbs: 9, fat: 15, fiber: 7 },
          createdAt: '2026-08-02T00:00:00.000Z',
        },
      ],
    });
  });

  it('filters by search query and selects an ingredient', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <SavedIngredientsPickerSheet
        open
        mode="replace"
        onClose={onClose}
        onSelect={onSelect}
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Заменить на сохранённый' }),
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByLabelText('Поиск сохранённого ингредиента'),
      { target: { value: 'греч' } },
    );

    expect(screen.getByText('Гречка отварная')).toBeInTheDocument();
    expect(screen.queryByText('Авокадо')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать Гречка отварная' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]?.id).toBe('ing-1');
    expect(onClose).toHaveBeenCalled();
  });

  it('removes ingredient when delete icon clicked without selecting', () => {
    const onSelect = vi.fn();
    render(
      <SavedIngredientsPickerSheet
        open
        mode="add"
        onClose={vi.fn()}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Удалить Авокадо из сохранённых' }),
    );
    expect(onSelect).not.toHaveBeenCalled();
    expect(
      useSavedIngredientsStore.getState().ingredients.map((i) => i.id),
    ).toEqual(['ing-1']);
  });
});
