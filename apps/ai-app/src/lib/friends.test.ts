import { describe, expect, it, vi } from 'vitest';
import {
  parseSharePhotosToFriends,
  parseStreakLength,
  parseCalorieStreakLength,
  resolveFriendTarget,
  sortFriendsByStreakDesc,
  allowsDevSelfFriendRequest,
  sumMealMacros,
  uniqueWeightsByDate,
  listAcceptedFriends,
  displayName,
  assertFriendship,
  buildFriendProfile,
  buildFriendStories,
  friendStoriesWindowStart,
  removeFriendship,
} from './friends.js';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
}));

function prismaMock() {
  return {
    user: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirst,
    },
  } as never;
}

describe('displayName', () => {
  it('prefers firstName, then @username, then fallback', () => {
    expect(displayName({ firstName: ' Alice ', username: 'bob' })).toBe('Alice');
    expect(displayName({ firstName: null, username: '@carol' })).toBe('@carol');
    expect(displayName({ firstName: '  ', username: '  ' })).toBe('Пользователь');
  });
});

describe('resolveFriendTarget', () => {
  it('finds user by numeric telegram id', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'u1',
      username: 'alice',
      firstName: 'Alice',
      photoUrl: null,
      telegramId: '12345',
    });

    const result = await resolveFriendTarget(prismaMock(), '12345');
    expect(result?.id).toBe('u1');
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { telegramId: '12345' },
      select: expect.any(Object),
    });
  });

  it('finds user by @username case-insensitively', async () => {
    mocks.findFirst.mockResolvedValue({
      id: 'u2',
      username: 'Bob',
      firstName: null,
      photoUrl: null,
      telegramId: '99',
    });

    const result = await resolveFriendTarget(prismaMock(), '@bob');
    expect(result?.id).toBe('u2');
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { username: { equals: 'bob', mode: 'insensitive' } },
      select: expect.any(Object),
    });
  });

  it('returns null for empty query', async () => {
    expect(await resolveFriendTarget(prismaMock(), '  ')).toBeNull();
  });

  it('finds user by plain username without @', async () => {
    mocks.findFirst.mockResolvedValue({
      id: 'u3',
      username: 'dave',
      firstName: null,
      photoUrl: null,
      telegramId: '77',
    });

    const result = await resolveFriendTarget(prismaMock(), 'dave');
    expect(result?.id).toBe('u3');
  });
});

describe('removeFriendship', () => {
  it('sets accepted row to declined', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'fr-1' });
    const update = vi.fn().mockResolvedValue({ status: 'declined' });
    await expect(
      removeFriendship(
        { friendRequest: { findFirst, update } } as never,
        'a',
        'b',
      ),
    ).resolves.toBe(true);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'fr-1' },
      data: { status: 'declined' },
    });
  });

  it('returns false when no accepted friendship', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const update = vi.fn();
    await expect(
      removeFriendship(
        { friendRequest: { findFirst, update } } as never,
        'a',
        'b',
      ),
    ).resolves.toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('assertFriendship', () => {
  it('returns true when accepted request exists', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'fr-1' });
    await expect(
      assertFriendship({ friendRequest: { findFirst } } as never, 'a', 'b'),
    ).resolves.toBe(true);
  });

  it('returns false when no accepted request', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    await expect(
      assertFriendship({ friendRequest: { findFirst } } as never, 'a', 'b'),
    ).resolves.toBe(false);
  });
});

describe('parseStreakLength', () => {
  it('reads currentLength from clientStreak json', () => {
    expect(parseStreakLength({ currentLength: 7 })).toBe(7);
    expect(parseStreakLength(null)).toBe(0);
    expect(parseStreakLength({ currentLength: -3.2 })).toBe(0);
    expect(parseStreakLength({ currentLength: Number.NaN })).toBe(0);
  });
});

describe('parseCalorieStreakLength', () => {
  it('reads nested currentLength and defaults missing clientStreak to 0', () => {
    expect(
      parseCalorieStreakLength({
        currentLength: 3,
        calorieStreak: { currentLength: 11 },
      }),
    ).toBe(11);
    expect(parseCalorieStreakLength(null)).toBe(0);
    expect(parseCalorieStreakLength({ currentLength: 3 })).toBe(0);
  });
});

describe('sortFriendsByStreakDesc', () => {
  it('sorts by streak descending', () => {
    const sorted = sortFriendsByStreakDesc([
      { userId: 'a', displayName: 'A', username: null, streak: 2, calorieStreak: 0, goalKg: null, weightKg: null },
      { userId: 'b', displayName: 'B', username: null, streak: 10, calorieStreak: 0, goalKg: null, weightKg: null },
      { userId: 'c', displayName: 'C', username: null, streak: 5, calorieStreak: 0, goalKg: null, weightKg: null },
    ]);
    expect(sorted.map((f) => f.userId)).toEqual(['b', 'c', 'a']);
  });

  it('does not sort by calorieStreak', () => {
    const sorted = sortFriendsByStreakDesc([
      { userId: 'a', displayName: 'A', username: null, streak: 2, calorieStreak: 50, goalKg: null, weightKg: null },
      { userId: 'b', displayName: 'B', username: null, streak: 10, calorieStreak: 1, goalKg: 70, weightKg: 75 },
    ]);
    expect(sorted.map((f) => f.userId)).toEqual(['b', 'a']);
  });
});

describe('sumMealMacros', () => {
  it('sums protein fat carbs from items array', () => {
    expect(
      sumMealMacros([
        { protein: 10, fat: 5, carbs: 20 },
        { protein: 2, fat: 1, carbs: 3 },
      ]),
    ).toEqual({ protein: 12, fat: 6, carbs: 23 });
  });

  it('returns zeros for non-array input', () => {
    expect(sumMealMacros(null)).toEqual({ protein: 0, fat: 0, carbs: 0 });
  });
});

describe('buildFriendProfile', () => {
  it('maps meals, weights, targets and sharePhotos flag', async () => {
    const mealTimestamp = new Date('2026-08-20T12:00:00.000Z');
    const findUnique = vi.fn().mockResolvedValue({
      id: 'friend-1',
      firstName: 'Friend',
      username: 'friend_user',
      clientStreak: { currentLength: 2, calorieStreak: { currentLength: 4 } },
      goalKg: 68,
      nutritionProfile: {
        targets: { kcal: 2000, protein: 120, fat: 70, carbs: 220, fiber: 25 },
      },
      clientSettings: { sharePhotosToFriends: false },
    });
    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm1',
        timestamp: mealTimestamp,
        name: 'Lunch',
        items: [{ protein: 20, fat: 10, carbs: 30 }],
        totalCalories: 350,
      },
    ]);
    const weightFindFirst = vi.fn().mockResolvedValue({ kg: 72.5 });
    const weightFindMany = vi.fn().mockResolvedValue([
      { date: '2026-08-01', kg: 73 },
      { date: '2026-08-02', kg: 72.5 },
    ]);

    const profile = await buildFriendProfile(
      {
        user: { findUnique },
        meal: { findMany: mealFindMany },
        weightEntry: { findFirst: weightFindFirst, findMany: weightFindMany },
      } as never,
      'friend-1',
    );

    expect(profile).toMatchObject({
      userId: 'friend-1',
      displayName: 'Friend',
      streak: 2,
      calorieStreak: 4,
      goalKg: 68,
      weightKg: 72.5,
      targets: { kcal: 2000, protein: 120, fat: 70, carbs: 220, fiber: 25 },
      meals: [
        {
          id: 'm1',
          name: 'Lunch',
          totalCalories: 350,
          protein: 20,
          fat: 10,
          carbs: 30,
        },
      ],
    });
    expect(profile?.weights).toEqual([
      { date: '2026-08-01', kg: 73 },
      { date: '2026-08-02', kg: 72.5 },
    ]);
  });

  it('returns photoIds only when meal has storyPublishedAt and MealPhoto exists', async () => {
    const uuid1 = '11111111-1111-4111-8111-111111111111';
    const uuid2 = '22222222-2222-4222-8222-222222222222';
    const mealTimestamp = new Date('2026-08-20T12:00:00.000Z');
    const findUnique = vi.fn().mockResolvedValue({
      id: 'friend-1',
      firstName: 'Friend',
      username: 'friend_user',
      clientStreak: null,
      goalKg: null,
      nutritionProfile: null,
      clientSettings: null,
    });
    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm1',
        timestamp: mealTimestamp,
        storyPublishedAt: mealTimestamp,
        name: 'Lunch',
        items: [],
        totalCalories: 350,
        imageUri: `meal-images/${uuid1}.jpg`,
        imageUris: [`meal-images/${uuid1}.jpg`, `meal-images/${uuid2}.jpg`],
      },
    ]);
    const mealPhotoFindMany = vi.fn().mockResolvedValue([{ id: uuid1 }]);
    const weightFindFirst = vi.fn().mockResolvedValue(null);
    const weightFindMany = vi.fn().mockResolvedValue([]);

    const profile = await buildFriendProfile(
      {
        user: { findUnique },
        meal: { findMany: mealFindMany },
        mealPhoto: { findMany: mealPhotoFindMany },
        weightEntry: { findFirst: weightFindFirst, findMany: weightFindMany },
      } as never,
      'friend-1',
    );

    expect(profile?.meals[0].photoIds).toEqual([uuid1]);
  });

  it('omits photoIds when meal is not published to stories', async () => {
    const uuid1 = '11111111-1111-4111-8111-111111111111';
    const findUnique = vi.fn().mockResolvedValue({
      id: 'friend-1',
      firstName: 'Friend',
      username: 'friend_user',
      clientStreak: null,
      goalKg: null,
      nutritionProfile: null,
      clientSettings: { sharePhotosToFriends: true },
    });
    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm1',
        timestamp: new Date('2026-08-20T12:00:00.000Z'),
        storyPublishedAt: null,
        name: 'Lunch',
        items: [],
        totalCalories: 350,
        imageUri: `meal-images/${uuid1}.jpg`,
        imageUris: [`meal-images/${uuid1}.jpg`],
      },
    ]);
    const mealPhotoFindMany = vi.fn();
    const weightFindFirst = vi.fn().mockResolvedValue(null);
    const weightFindMany = vi.fn().mockResolvedValue([]);

    const profile = await buildFriendProfile(
      {
        user: { findUnique },
        meal: { findMany: mealFindMany },
        mealPhoto: { findMany: mealPhotoFindMany },
        weightEntry: { findFirst: weightFindFirst, findMany: weightFindMany },
      } as never,
      'friend-1',
    );

    expect(mealPhotoFindMany).not.toHaveBeenCalled();
    expect(profile?.meals[0]).not.toHaveProperty('photoIds');
  });

  it('returns null when user is missing', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    await expect(
      buildFriendProfile({ user: { findUnique } } as never, 'missing'),
    ).resolves.toBeNull();
  });

  it('includes full meal items, portions, totalGrams, foodType and micronutrients for copying', async () => {
    const findUnique = vi.fn().mockResolvedValue({
      id: 'friend-1',
      firstName: 'Friend',
      username: 'friend_user',
      clientStreak: null,
      goalKg: null,
      nutritionProfile: null,
      clientSettings: { sharePhotosToFriends: false },
    });
    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm-full',
        timestamp: new Date('2026-08-20T12:00:00.000Z'),
        name: 'Боул с лососем',
        items: [
          {
            id: 'i-1',
            name: 'Лосось',
            calories: 250,
            protein: 24,
            carbs: 0,
            fat: 17,
            fiber: 0,
            grams: 120,
          },
          {
            id: 'i-2',
            name: 'Рис',
            calories: 200,
            protein: 4,
            carbs: 44,
            fat: 1,
            fiber: 1,
            grams: 150,
          },
        ],
        totalCalories: 450,
        portions: 1,
        totalGrams: 270,
        foodType: 'bowl',
        micronutrients: [{ id: 'vitaminD', amount: 12, unit: 'µg' }],
        imageUri: null,
        imageUris: null,
      },
    ]);
    const weightFindFirst = vi.fn().mockResolvedValue(null);
    const weightFindMany = vi.fn().mockResolvedValue([]);

    const profile = await buildFriendProfile(
      {
        user: { findUnique },
        meal: { findMany: mealFindMany },
        weightEntry: { findFirst: weightFindFirst, findMany: weightFindMany },
      } as never,
      'friend-1',
    );

    expect(profile?.meals[0]).toMatchObject({
      id: 'm-full',
      name: 'Боул с лососем',
      totalCalories: 450,
      portions: 1,
      totalGrams: 270,
      foodType: 'bowl',
      micronutrients: [{ id: 'vitaminD', amount: 12, unit: 'µg' }],
      items: [
        {
          name: 'Лосось',
          calories: 250,
          protein: 24,
          carbs: 0,
          fat: 17,
          fiber: 0,
          grams: 120,
        },
        {
          name: 'Рис',
          calories: 200,
          protein: 4,
          carbs: 44,
          fat: 1,
          fiber: 1,
          grams: 150,
        },
      ],
    });
  });
});

describe('parseSharePhotosToFriends', () => {
  it('defaults to false when field missing', () => {
    expect(parseSharePhotosToFriends({ customInstructions: '' })).toBe(false);
    expect(parseSharePhotosToFriends(null)).toBe(false);
  });

  it('reads explicit true', () => {
    expect(
      parseSharePhotosToFriends({
        customInstructions: '',
        customInstructionsEnabled: true,
        aiModel: 'google/gemini-3-flash-preview',
        featureVitamins: true,
        featureHealthiness: true,
        featureComposition: true,
        calendarRings: { kcal: true, protein: true, fat: false, carbs: false },
        sharePhotosToFriends: true,
      }),
    ).toBe(true);
  });
});

describe('uniqueWeightsByDate', () => {
  it('keeps the last kg for a repeated date', () => {
    expect(
      uniqueWeightsByDate([
        { date: '2026-08-01', kg: 72 },
        { date: '2026-08-02', kg: 71.5 },
        { date: '2026-08-01', kg: 71.8 },
      ]),
    ).toEqual([
      { date: '2026-08-01', kg: 71.8 },
      { date: '2026-08-02', kg: 71.5 },
    ]);
  });
});

describe('listAcceptedFriends', () => {
  it('includes latest weightKg and goalKg for each friend', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        fromUserId: 'me',
        toUserId: 'friend',
        fromUser: {
          id: 'me',
          firstName: 'Me',
          username: 'me',
          photoUrl: null,
          clientStreak: null,
          goalKg: null,
          weightEntries: [],
        },
        toUser: {
          id: 'friend',
          firstName: 'Demo',
          username: 'demo_user',
          photoUrl: null,
          clientStreak: { currentLength: 4 },
          goalKg: 70,
          weightEntries: [{ kg: 75.2 }],
        },
      },
    ]);

    const result = await listAcceptedFriends(
      { friendRequest: { findMany } } as never,
      'me',
    );

    expect(result).toEqual([
      {
        userId: 'friend',
        displayName: 'Demo',
        username: 'demo_user',
        streak: 4,
        calorieStreak: 0,
        goalKg: 70,
        weightKg: 75.2,
      },
    ]);
  });
});

describe('allowsDevSelfFriendRequest', () => {
  it('is true outside production', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    expect(allowsDevSelfFriendRequest()).toBe(true);
    process.env.NODE_ENV = 'test';
    expect(allowsDevSelfFriendRequest()).toBe(true);
    process.env.NODE_ENV = prev;
  });

  it('is false in production', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    expect(allowsDevSelfFriendRequest()).toBe(false);
    process.env.NODE_ENV = prev;
  });
});

describe('friendStoriesWindowStart', () => {
  it('returns exactly 24 hours before now', () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    expect(friendStoriesWindowStart(now).toISOString()).toBe(
      '2026-12-08T12:00:00.000Z',
    );
  });
});

describe('buildFriendStories', () => {
  const photo1 = '11111111-1111-4111-8111-111111111111';
  const photo2 = '22222222-2222-4222-8222-222222222222';
  const photoPrivate = '33333333-3333-4333-8333-333333333333';

  it('returns empty array when neither user nor friends have stories', async () => {
    const userFindUnique = vi.fn().mockResolvedValue({
      id: 'me',
      firstName: 'Me',
      username: 'me',
      photoUrl: null,
    });
    const friendRequestFindMany = vi.fn().mockResolvedValue([]);
    const mealFindMany = vi.fn().mockResolvedValue([]);
    const res = await buildFriendStories(
      {
        user: { findUnique: userFindUnique },
        friendRequest: { findMany: friendRequestFindMany },
        meal: { findMany: mealFindMany },
      } as never,
      'me',
    );
    expect(res).toEqual([]);
  });

  it('includes own stories first, reveals photos/text only for published meals, and supports old published meals', async () => {
    const now = new Date('2026-12-09T15:00:00.000Z');
    const userFindUnique = vi.fn().mockResolvedValue({
      id: 'me',
      firstName: 'Me',
      username: 'me',
      photoUrl: null,
    });
    const friendRequestFindMany = vi.fn().mockResolvedValue([
      {
        fromUserId: 'me',
        toUserId: 'friend-a',
        fromUser: { id: 'me', firstName: 'Me', username: 'me', photoUrl: null },
        toUser: {
          id: 'friend-a',
          firstName: 'Алексей',
          username: 'alex',
          photoUrl: 'https://t.me/alex.jpg',
        },
      },
      {
        fromUserId: 'friend-b',
        toUserId: 'me',
        fromUser: {
          id: 'friend-b',
          firstName: 'Мария',
          username: 'maria',
          photoUrl: null,
        },
        toUser: { id: 'me', firstName: 'Me', username: 'me', photoUrl: null },
      },
      {
        fromUserId: 'me',
        toUserId: 'friend-empty',
        fromUser: { id: 'me', firstName: 'Me', username: 'me', photoUrl: null },
        toUser: {
          id: 'friend-empty',
          firstName: 'Пустой',
          username: 'empty',
          photoUrl: null,
        },
      },
    ]);

    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm-me-old',
        userId: 'me',
        timestamp: new Date('2026-12-05T10:00:00.000Z'),
        storyPublishedAt: new Date('2026-12-09T11:00:00.000Z'),
        storyText: 'Старый вкусный завтрак',
        name: 'Блины',
        totalCalories: 420,
        portions: 1,
        totalGrams: 200,
        foodType: 'bakery',
        healthiness: 6,
        healthinessReason: null,
        micronutrients: null,
        imageUri: `meal-images/${photo1}.jpg`,
        imageUris: [`meal-images/${photo1}.jpg`],
        items: [],
      },
      {
        id: 'm-a-1',
        userId: 'friend-a',
        timestamp: new Date('2026-12-09T08:00:00.000Z'),
        storyPublishedAt: new Date('2026-12-09T09:00:00.000Z'),
        storyText: 'Вкусная каша',
        name: 'Овсянка',
        totalCalories: 320,
        portions: 1,
        totalGrams: 250,
        foodType: 'bowl',
        healthiness: 9,
        healthinessReason: 'Много клетчатки',
        micronutrients: [{ id: 'vit_c', amount: 12, unit: 'mg' }],
        imageUri: `meal-images/${photo1}.jpg`,
        imageUris: [`meal-images/${photo1}.jpg`, `meal-images/${photo2}.jpg`],
        items: [
          { name: 'Овсянка', calories: 320, protein: 11, fat: 6, carbs: 54, fiber: 5, grams: 250 },
        ],
      },
      {
        id: 'm-b-1',
        userId: 'friend-b',
        timestamp: new Date('2026-12-09T13:00:00.000Z'),
        storyPublishedAt: null,
        storyText: null,
        name: 'Пицца Маргарита',
        totalCalories: 780,
        portions: 1,
        totalGrams: 380,
        foodType: 'pizza',
        healthiness: 5,
        healthinessReason: null,
        micronutrients: null,
        imageUri: `meal-images/${photoPrivate}.jpg`,
        imageUris: [`meal-images/${photoPrivate}.jpg`],
        items: [
          { name: 'Тесто и сыр', calories: 780, protein: 32, fat: 28, carbs: 96, fiber: 3, grams: 380 },
        ],
      },
      {
        id: 'm-a-2',
        userId: 'friend-a',
        timestamp: new Date('2026-12-09T14:00:00.000Z'),
        storyPublishedAt: null,
        storyText: null,
        name: 'Салат Цезарь',
        totalCalories: 450,
        portions: null,
        totalGrams: 300,
        foodType: 'salad',
        healthiness: 8,
        healthinessReason: 'Хороший баланс белка',
        micronutrients: null,
        imageUri: null,
        imageUris: null,
        items: [
          { name: 'Курица и салат', calories: 450, protein: 35, fat: 20, carbs: 25, fiber: 4, grams: 300 },
        ],
      },
    ]);

    const mealPhotoFindMany = vi.fn().mockResolvedValue([
      { id: photo1, userId: 'me' },
      { id: photo1, userId: 'friend-a' },
    ]);

    const stories = await buildFriendStories(
      {
        user: { findUnique: userFindUnique },
        friendRequest: { findMany: friendRequestFindMany },
        meal: { findMany: mealFindMany },
        mealPhoto: { findMany: mealPhotoFindMany },
      } as never,
      'me',
      now,
    );

    expect(mealPhotoFindMany).toHaveBeenCalledWith({
      where: {
        userId: { in: ['me', 'friend-a'] },
        id: { in: [photo1, photo2] },
      },
      select: { id: true, userId: true },
    });

    expect(stories).toHaveLength(3);
    expect(stories.map((s) => s.userId)).toEqual(['me', 'friend-a', 'friend-b']);

    const selfGroup = stories[0]!;
    expect(selfGroup.isOwn).toBe(true);
    expect(selfGroup.latestMealAt).toBe('2026-12-09T11:00:00.000Z');
    expect(selfGroup.meals[0]).toMatchObject({
      id: 'm-me-old',
      storyText: 'Старый вкусный завтрак',
      storyPublishedAt: '2026-12-09T11:00:00.000Z',
      photoIds: [photo1],
    });

    const alex = stories[1]!;
    expect(alex.photoUrl).toBe('https://t.me/alex.jpg');
    expect(alex.latestMealAt).toBe('2026-12-09T14:00:00.000Z');
    expect(alex.meals.map((m) => m.id)).toEqual(['m-a-1', 'm-a-2']);
    expect(alex.meals[0]).toMatchObject({
      id: 'm-a-1',
      fiber: 5,
      foodType: 'bowl',
      healthiness: 9,
      healthinessReason: 'Много клетчатки',
      storyText: 'Вкусная каша',
      photoIds: [photo1],
    });
    expect(alex.meals[1]!.photoIds).toBeUndefined();

    const maria = stories[2]!;
    expect(maria.photoUrl).toBeUndefined();
    expect(maria.meals[0]).toMatchObject({
      id: 'm-b-1',
      name: 'Пицца Маргарита',
      foodType: 'pizza',
      fiber: 3,
      totalCalories: 780,
    });
    expect(maria.meals[0]!.photoIds).toBeUndefined();
  });

  it('skips mealPhoto query completely when no meal is published to stories', async () => {
    const userFindUnique = vi.fn().mockResolvedValue(null);
    const friendRequestFindMany = vi.fn().mockResolvedValue([
      {
        fromUserId: 'me',
        toUserId: 'friend-b',
        fromUser: { id: 'me', firstName: 'Me', username: 'me', photoUrl: null },
        toUser: {
          id: 'friend-b',
          firstName: 'Мария',
          username: 'maria',
          photoUrl: null,
        },
      },
    ]);
    const mealFindMany = vi.fn().mockResolvedValue([
      {
        id: 'm-b-1',
        userId: 'friend-b',
        timestamp: new Date('2026-12-09T13:00:00.000Z'),
        storyPublishedAt: null,
        storyText: null,
        name: 'Бургер',
        totalCalories: 600,
        portions: 1,
        totalGrams: 280,
        foodType: 'burger',
        healthiness: null,
        healthinessReason: null,
        micronutrients: null,
        imageUri: `meal-images/${photoPrivate}.jpg`,
        imageUris: [`meal-images/${photoPrivate}.jpg`],
        items: [],
      },
    ]);
    const mealPhotoFindMany = vi.fn();

    const stories = await buildFriendStories(
      {
        user: { findUnique: userFindUnique },
        friendRequest: { findMany: friendRequestFindMany },
        meal: { findMany: mealFindMany },
        mealPhoto: { findMany: mealPhotoFindMany },
      } as never,
      'me',
    );

    expect(mealPhotoFindMany).not.toHaveBeenCalled();
    expect(stories[0]?.meals[0]?.photoIds).toBeUndefined();
  });
});
