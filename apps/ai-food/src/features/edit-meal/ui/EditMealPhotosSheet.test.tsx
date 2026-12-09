import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Meal } from '@ai-food/shared-types';
import { useDiaryStore } from '@/entities/meal';

const mocks = vi.hoisted(() => ({
  saveMealImage: vi.fn(),
  queueDiarySync: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastMessage: vi.fn(),
}));

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    saveMealImage: (...args: unknown[]) => mocks.saveMealImage(...args),
  };
});

vi.mock('@/features/diary-sync', () => ({
  queueDiarySync: (...args: unknown[]) => mocks.queueDiarySync(...args),
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
    message: (...args: unknown[]) => mocks.toastMessage(...args),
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
    }) => (open ? <div data-testid="edit-photos-sheet">{children}</div> : null),
  };
});

import { EditMealPhotosSheet } from './EditMealPhotosSheet';

const baseMeal: Meal = {
  id: 'm1',
  timestamp: '2026-06-24T12:00:00.000Z',
  name: 'Салат',
  items: [],
  totalCalories: 200,
  imageUri: 'meal-images/p1.jpg',
  imageUris: ['meal-images/p1.jpg'],
};

describe('EditMealPhotosSheet', () => {
  beforeEach(async () => {
    mocks.saveMealImage.mockReset();
    mocks.queueDiarySync.mockReset();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    mocks.toastMessage.mockReset();
    await act(async () => {
      await useDiaryStore.persist.rehydrate();
    });
    useDiaryStore.setState({ meals: [{ ...baseMeal }], selectedDate: new Date() });
  });

  it('adds new photos and syncs meal', async () => {
    mocks.saveMealImage.mockResolvedValue('meal-images/p2.jpg');

    render(
      <EditMealPhotosSheet
        open
        onClose={vi.fn()}
        mealId="m1"
        imageUris={['meal-images/p1.jpg']}
        images={{ srcs: ['blob:1'], settled: true, onImageError: vi.fn() }}
      />,
    );

    const file = new File(['img'], 'new.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Выбрать фото для добавления'), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(useDiaryStore.getState().meals[0]?.imageUris).toEqual([
        'meal-images/p1.jpg',
        'meal-images/p2.jpg',
      ]);
    });
    expect(mocks.queueDiarySync).toHaveBeenCalledWith({
      mode: 'upsert',
      mealIds: ['m1'],
    });
  });

  it('replaces a photo at the clicked index', async () => {
    mocks.saveMealImage.mockResolvedValue('meal-images/replaced.jpg');

    render(
      <EditMealPhotosSheet
        open
        onClose={vi.fn()}
        mealId="m1"
        imageUris={['meal-images/p1.jpg', 'meal-images/p2.jpg']}
        images={{
          srcs: ['blob:1', 'blob:2'],
          settled: true,
          onImageError: vi.fn(),
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Заменить фото 2' }));
    const file = new File(['img'], 'rep.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Выбрать фото для замены'), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(useDiaryStore.getState().meals[0]?.imageUris).toEqual([
        'meal-images/p1.jpg',
        'meal-images/replaced.jpg',
      ]);
    });
  });

  it('deletes the last photo and clears imageUri/imageUris', () => {
    render(
      <EditMealPhotosSheet
        open
        onClose={vi.fn()}
        mealId="m1"
        imageUris={['meal-images/p1.jpg']}
        images={{ srcs: ['blob:1'], settled: true, onImageError: vi.fn() }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото 1' }));

    const meal = useDiaryStore.getState().meals[0];
    expect(meal?.imageUri).toBeUndefined();
    expect(meal?.imageUris).toBeUndefined();
    expect(mocks.queueDiarySync).toHaveBeenCalledWith({
      mode: 'upsert',
      mealIds: ['m1'],
    });
  });
});
