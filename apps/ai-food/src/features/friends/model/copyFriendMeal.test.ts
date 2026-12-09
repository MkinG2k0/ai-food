import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDiaryStore } from '@/entities/meal';
import type { FriendProfileMeal } from '../api/friendsApi';

const mocks = vi.hoisted(() => ({
  queueDiarySync: vi.fn(),
  fetchFriendMealPhotoBlobApi: vi.fn(),
  saveMealImage: vi.fn(),
}));

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/features/diary-sync', () => ({
  queueDiarySync: (...args: unknown[]) => mocks.queueDiarySync(...args),
}));

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    fetchFriendMealPhotoBlobApi: (...args: unknown[]) =>
      mocks.fetchFriendMealPhotoBlobApi(...args),
    saveMealImage: (...args: unknown[]) => mocks.saveMealImage(...args),
  };
});

import {
  buildCopiedMealFromFriend,
  copyFriendMealToDiary,
} from './copyFriendMeal';

const friendMeal: FriendProfileMeal = {
  id: 'friend-meal-1',
  timestamp: '2026-08-18T12:00:00.000Z',
  name: 'Боул с тунцом',
  totalCalories: 480,
  protein: 36,
  fat: 14,
  carbs: 50,
  portions: 1,
  totalGrams: 320,
  foodType: 'bowl',
  items: [
    {
      name: 'Тунец',
      calories: 220,
      protein: 30,
      carbs: 0,
      fat: 10,
      fiber: 0,
      grams: 150,
    },
    {
      name: 'Рис',
      calories: 260,
      protein: 6,
      carbs: 50,
      fat: 4,
      fiber: 2,
      grams: 170,
    },
  ],
};

describe('copyFriendMeal', () => {
  beforeEach(() => {
    mocks.queueDiarySync.mockReset();
    mocks.fetchFriendMealPhotoBlobApi.mockReset();
    mocks.saveMealImage.mockReset();
    useDiaryStore.setState({ meals: [], pendingDeletes: [], selectedDate: new Date() });
  });

  it('builds a new ready Meal with fresh ids and copied items', () => {
    const copied = buildCopiedMealFromFriend(friendMeal);
    expect(copied.id).not.toBe(friendMeal.id);
    expect(copied.name).toBe('Боул с тунцом');
    expect(copied.status).toBe('ready');
    expect(copied.totalCalories).toBe(480);
    expect(copied.totalGrams).toBe(320);
    expect(copied.foodType).toBe('bowl');
    expect(copied.items).toHaveLength(2);
    expect(copied.items[0].name).toBe('Тунец');
    expect(copied.items[0].id).toBeTruthy();
  });

  it('creates a single fallback item when friend meal omits items', () => {
    const { items: _omit, ...summaryOnly } = friendMeal;
    const copied = buildCopiedMealFromFriend(summaryOnly);
    expect(copied.items).toHaveLength(1);
    expect(copied.items[0]).toMatchObject({
      name: 'Боул с тунцом',
      calories: 480,
      protein: 36,
      fat: 14,
      carbs: 50,
    });
  });

  it('copies meal into diary store, copies friend photos when available, and queues sync', async () => {
    mocks.fetchFriendMealPhotoBlobApi.mockResolvedValue(
      new Blob(['jpg'], { type: 'image/jpeg' }),
    );
    mocks.saveMealImage.mockResolvedValue('meal-images/copied.jpg');

    const copied = await copyFriendMealToDiary(
      { ...friendMeal, photoIds: ['p1'] },
      'friend-1',
    );

    expect(mocks.fetchFriendMealPhotoBlobApi).toHaveBeenCalledWith('friend-1', 'p1');
    expect(copied.imageUri).toBe('meal-images/copied.jpg');
    expect(useDiaryStore.getState().meals).toHaveLength(1);
    expect(useDiaryStore.getState().meals[0].id).toBe(copied.id);
    expect(mocks.queueDiarySync).toHaveBeenCalledWith({
      mode: 'upsert',
      mealIds: [copied.id],
    });
  });

  it('still copies meal if friend photo download fails', async () => {
    mocks.fetchFriendMealPhotoBlobApi.mockRejectedValue(new Error('network'));

    const copied = await copyFriendMealToDiary(
      { ...friendMeal, photoIds: ['p1'] },
      'friend-1',
    );

    expect(copied.imageUri).toBeUndefined();
    expect(useDiaryStore.getState().meals).toHaveLength(1);
  });
});
